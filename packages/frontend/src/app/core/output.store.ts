import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Diagnostic, GenerateRequest, GenerateResult } from '@xpleria/structogen-common';
import { StructogenBridge } from './bridge';
import { ProjectStore, type TemplateChange } from './project.store';
import { ToastService } from './toast.service';
import { buildFileTree, flattenTree, sortDiagnostics } from './util';

export type OutputMode = 'preview' | 'generate' | 'check';

/** State and actions of the Output screen. */
@Injectable({ providedIn: 'root' })
export class OutputStore {
  private readonly bridge = inject(StructogenBridge);
  private readonly project = inject(ProjectStore);
  private readonly toasts = inject(ToastService);

  /** null = all targets. */
  private readonly chosen = signal<string[] | null>(null);
  readonly result = signal<GenerateResult | null>(null);
  readonly mode = signal<OutputMode | null>(null);
  readonly busy = signal(false);
  readonly selectedPath = signal<string | null>(null);
  readonly collapsed = signal<ReadonlySet<string>>(new Set());
  /** Number of automatic preview refreshes caused by template saves. */
  readonly liveRefreshes = signal(0);

  readonly availableTargets = computed(() => this.project.project()?.targets ?? []);
  readonly targets = computed(() => {
    const all = this.availableTargets().map((t) => t.name);
    const c = this.chosen();
    return c === null ? all : c.filter((n) => all.includes(n));
  });

  readonly files = computed(() => this.result()?.files ?? []);
  readonly tree = computed(() => buildFileTree(this.files().map((f) => f.path)));
  readonly flatTree = computed(() => flattenTree(this.tree(), this.collapsed()));
  readonly selectedFile = computed(() => {
    const p = this.selectedPath();
    return p ? (this.files().find((f) => f.path === p) ?? null) : null;
  });
  readonly diagnostics = computed<Diagnostic[]>(() => sortDiagnostics(this.result()?.diagnostics ?? []));
  readonly writtenCount = computed(() => (this.mode() === 'generate' ? (this.result()?.outputFiles.length ?? 0) : null));
  readonly staleFiles = computed(() => (this.mode() === 'check' ? (this.result()?.staleFiles ?? []) : null));

  constructor() {
    effect(() => {
      const change = this.project.templateChange();
      if (change) untracked(() => void this.onTemplateChanged(change));
    });
  }

  isTargetSelected(name: string): boolean {
    return this.targets().includes(name);
  }

  toggleTarget(name: string): void {
    const cur = this.targets();
    this.chosen.set(cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name]);
  }

  toggleFolder(path: string): void {
    this.collapsed.update((s) => {
      const next = new Set(s);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  }

  selectFile(path: string): void {
    this.selectedPath.set(path);
  }

  private request(extra: Partial<GenerateRequest> = {}): GenerateRequest | null {
    const p = this.project.project();
    if (!p || this.targets().length === 0) return null;
    return { projectFile: p.projectFile, targets: this.targets(), ...extra };
  }

  async preview(silent = false): Promise<void> {
    await this.execute('preview', (req) => this.bridge.api.preview(req), {}, silent);
  }

  async generate(): Promise<void> {
    await this.execute('generate', (req) => this.bridge.api.generate(req), {});
  }

  /** Reports stale files without writing. */
  async check(): Promise<void> {
    await this.execute('check', (req) => this.bridge.api.generate(req), { check: true });
  }

  private async execute(
    mode: OutputMode,
    call: (req: GenerateRequest) => Promise<GenerateResult>,
    extra: Partial<GenerateRequest>,
    silent = false,
  ): Promise<void> {
    const req = this.request(extra);
    if (!req) {
      if (!silent) this.toasts.info('Select at least one target first.');
      return;
    }
    this.busy.set(true);
    try {
      const res = await this.toasts.attempt(() => call(req));
      if (!res) return;
      // A check/generate result keeps the previous preview tree when it has no files.
      this.result.set(res.files || mode === 'preview' ? res : { ...res, files: this.result()?.files });
      this.mode.set(mode);
      const files = res.files ?? this.files();
      const sel = this.selectedPath();
      if (!sel || !files.some((f) => f.path === sel)) this.selectedPath.set(files[0]?.path ?? null);
    } finally {
      this.busy.set(false);
    }
  }

  /** Live preview: re-render when a template of a previewed set changes. */
  async onTemplateChanged(change: TemplateChange): Promise<void> {
    if (this.mode() !== 'preview' || !this.result()) return;
    const usesSet = this.availableTargets().some((t) => this.targets().includes(t.name) && t.templateSet === change.set);
    if (!usesSet) return;
    this.liveRefreshes.update((n) => n + 1);
    await this.preview(true);
  }

  reset(): void {
    this.chosen.set(null);
    this.result.set(null);
    this.mode.set(null);
    this.selectedPath.set(null);
    this.collapsed.set(new Set());
  }
}
