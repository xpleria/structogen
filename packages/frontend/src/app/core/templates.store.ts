import { Injectable, computed, inject, signal } from '@angular/core';
import type { EjectResult, TemplateLayerKind, TemplateSetDetails, TemplateSetSummary } from '@xpleria/structogen-common';
import { StructogenBridge } from './bridge';
import { ProjectStore } from './project.store';
import { ToastService } from './toast.service';

export interface OutputRow {
  template: string;
  for: string;
  path: string;
  when?: string;
}

export interface OptionRow {
  key: string;
  value: string;
}

export interface TemplateRow {
  name: string;
  origin: TemplateLayerKind;
  dirty: boolean;
}

export function manifestOutputs(manifest: Record<string, unknown> | undefined): OutputRow[] {
  const raw = manifest?.['outputs'];
  if (!Array.isArray(raw)) return [];
  return raw.map((o: Record<string, unknown>) => ({
    template: String(o['template'] ?? ''),
    for: String(o['for'] ?? ''),
    path: String(o['path'] ?? ''),
    when: o['when'] === undefined ? undefined : String(o['when']),
  }));
}

export function manifestOptions(manifest: Record<string, unknown> | undefined): OptionRow[] {
  const raw = manifest?.['options'];
  if (!raw || typeof raw !== 'object') return [];
  return Object.entries(raw as Record<string, unknown>).map(([key, value]) => ({ key, value: JSON.stringify(value) }));
}

/** State and actions of the Templates screen. */
@Injectable({ providedIn: 'root' })
export class TemplatesStore {
  private readonly bridge = inject(StructogenBridge);
  private readonly project = inject(ProjectStore);
  private readonly toasts = inject(ToastService);

  readonly sets = signal<TemplateSetSummary[]>([]);
  readonly selectedSet = signal<string | null>(null);
  readonly details = signal<TemplateSetDetails | null>(null);
  readonly selectedTemplate = signal<string | null>(null);
  readonly lastEject = signal<(EjectResult & { set: string }) | null>(null);
  readonly busy = signal(false);
  /** Unsaved editor content keyed `set/template`; survives switching files. */
  private readonly drafts = signal<Record<string, string>>({});

  readonly outputs = computed(() => manifestOutputs(this.details()?.manifest));
  readonly options = computed(() => manifestOptions(this.details()?.manifest));

  readonly templateRows = computed<TemplateRow[]>(() => {
    const d = this.details();
    if (!d) return [];
    return Object.keys(d.templates)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ name, origin: d.origins[name] ?? 'plugin', dirty: this.draftKey(d.name, name) in this.drafts() }));
  });

  readonly selectedOrigin = computed<TemplateLayerKind | null>(() => {
    const t = this.selectedTemplate();
    return t ? (this.details()?.origins[t] ?? null) : null;
  });

  readonly original = computed(() => {
    const t = this.selectedTemplate();
    return t ? (this.details()?.templates[t] ?? '') : '';
  });

  /** Text shown in the editor: the draft when one exists, else the saved source. */
  readonly content = computed(() => {
    const d = this.details();
    const t = this.selectedTemplate();
    if (!d || !t) return '';
    return this.drafts()[this.draftKey(d.name, t)] ?? this.original();
  });

  readonly dirty = computed(() => this.content() !== this.original());

  /** The save will create a project override (the effective file is not in the project layer). */
  readonly savesAsOverride = computed(() => {
    const o = this.selectedOrigin();
    return o !== null && o !== 'project';
  });

  private draftKey(set: string, template: string): string {
    return `${set}/${template}`;
  }

  private get projectFile(): string | undefined {
    return this.project.project()?.projectFile;
  }

  async load(): Promise<void> {
    const list = await this.toasts.attempt(() => this.bridge.api.listTemplateSets(this.projectFile));
    if (!list) return;
    this.sets.set(list);
    const current = this.selectedSet();
    if (current && list.some((s) => s.name === current)) {
      await this.refreshDetails();
    } else {
      this.selectedSet.set(null);
      this.details.set(null);
      this.selectedTemplate.set(null);
      if (list[0]) await this.selectSet(list[0].name);
    }
  }

  async selectSet(name: string): Promise<void> {
    const d = await this.toasts.attempt(() => this.bridge.api.getTemplateSet(name, this.projectFile));
    if (!d) return;
    this.selectedSet.set(name);
    this.details.set(d);
    const names = Object.keys(d.templates).sort();
    const keep = this.selectedTemplate();
    this.selectedTemplate.set(keep && names.includes(keep) ? keep : (names.includes('class') ? 'class' : (names[0] ?? null)));
  }

  selectTemplate(name: string): void {
    if (this.details()?.templates[name] !== undefined) this.selectedTemplate.set(name);
  }

  setDraft(text: string): void {
    const d = this.details();
    const t = this.selectedTemplate();
    if (!d || !t) return;
    const key = this.draftKey(d.name, t);
    this.drafts.update((m) => {
      const next = { ...m };
      if (text === this.original()) delete next[key];
      else next[key] = text;
      return next;
    });
  }

  discardDraft(): void {
    this.setDraft(this.original());
  }

  private clearDraft(set: string, template: string): void {
    this.drafts.update((m) => {
      const next = { ...m };
      delete next[this.draftKey(set, template)];
      return next;
    });
  }

  /** Saves the selected template into the project layer (creating an override when needed). */
  async save(): Promise<boolean> {
    const pf = this.projectFile;
    const set = this.selectedSet();
    const tpl = this.selectedTemplate();
    if (!pf || !set || !tpl) return false;
    const wasOverride = this.savesAsOverride();
    const text = this.content();
    this.busy.set(true);
    try {
      const ok = await this.toasts.attempt(async () => {
        await this.bridge.api.saveProjectTemplate(pf, set, tpl, text);
        return true;
      });
      if (!ok) return false;
      this.clearDraft(set, tpl);
      await this.reloadAfterChange(set);
      if (wasOverride) this.toasts.info(`Saved '${tpl}' as a project override.`);
      return true;
    } finally {
      this.busy.set(false);
    }
  }

  /** Deletes the project copy of the selected template so the lower layer applies again. */
  async revert(): Promise<boolean> {
    const pf = this.projectFile;
    const set = this.selectedSet();
    const tpl = this.selectedTemplate();
    if (!pf || !set || !tpl || this.selectedOrigin() !== 'project') return false;
    this.busy.set(true);
    try {
      const ok = await this.toasts.attempt(async () => {
        await this.bridge.api.revertProjectTemplate(pf, set, tpl);
        return true;
      });
      if (!ok) return false;
      this.clearDraft(set, tpl);
      await this.reloadAfterChange(set);
      return true;
    } finally {
      this.busy.set(false);
    }
  }

  /** Copies the set's files into the project layer without overwriting (unless force). */
  async eject(force = false): Promise<EjectResult | undefined> {
    const pf = this.projectFile;
    const set = this.selectedSet();
    if (!pf || !set) return undefined;
    this.busy.set(true);
    try {
      const res = await this.toasts.attempt(() => this.bridge.api.ejectTemplates(pf, set, undefined, force));
      if (!res) return undefined;
      this.lastEject.set({ ...res, set });
      await this.reloadAfterChange(set);
      return res;
    } finally {
      this.busy.set(false);
    }
  }

  private async reloadAfterChange(set: string): Promise<void> {
    const list = await this.toasts.attempt(() => this.bridge.api.listTemplateSets(this.projectFile));
    if (list) this.sets.set(list);
    await this.refreshDetails();
    this.project.notifyTemplateChanged(set);
  }

  private async refreshDetails(): Promise<void> {
    const set = this.selectedSet();
    if (set) await this.selectSet(set);
  }

  reset(): void {
    this.sets.set([]);
    this.selectedSet.set(null);
    this.details.set(null);
    this.selectedTemplate.set(null);
    this.lastEject.set(null);
    this.drafts.set({});
  }
}
