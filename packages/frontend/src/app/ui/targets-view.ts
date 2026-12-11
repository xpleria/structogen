import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { ProjectConfig, TargetSummary } from '@xpleria/structogen-common';
import { ProjectStore } from '../core/project.store';
import { ToastService } from '../core/toast.service';

/** Parses the options editor text; returns the object or an error message. */
export function parseOptionsJson(text: string): { value?: Record<string, unknown>; error?: string } {
  const t = text.trim();
  if (t === '') return { value: {} };
  try {
    const v: unknown = JSON.parse(t);
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return { error: 'Options must be a JSON object.' };
    return { value: v as Record<string, unknown> };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

@Component({
  selector: 'app-targets-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack">
      <h3>Targets</h3>
      @for (t of targets(); track t.name) {
        <section class="card">
          <header class="row">
            <strong>{{ t.name }}</strong>
            <span class="badge">{{ t.templateSet }}</span>
            <span class="mono muted ellipsis" [title]="t.outputDir">{{ t.outputDir }}</span>
          </header>
          <label class="field">
            <span>Options (JSON object)</span>
            <textarea
              class="mono"
              rows="5"
              spellcheck="false"
              [value]="textFor(t)"
              (input)="edit(t.name, $any($event.target).value)"
              [attr.aria-invalid]="errors()[t.name] ? 'true' : null"
            ></textarea>
          </label>
          @if (errors()[t.name]; as err) {
            <p class="error-text" role="alert">{{ err }}</p>
          }
          <button type="button" class="primary" [disabled]="!isDirty(t) || store.busy()" (click)="save(t)">Save</button>
        </section>
      } @empty {
        <p class="muted">The project has no targets.</p>
      }
    </div>
  `,
})
export class TargetsView {
  protected readonly store = inject(ProjectStore);
  private readonly toasts = inject(ToastService);

  private readonly drafts = signal<Record<string, string>>({});
  protected readonly errors = signal<Record<string, string>>({});

  protected targets(): TargetSummary[] {
    return this.store.project()?.targets ?? [];
  }

  protected textFor(t: TargetSummary): string {
    return this.drafts()[t.name] ?? JSON.stringify(t.options, null, 2);
  }

  protected isDirty(t: TargetSummary): boolean {
    const d = this.drafts()[t.name];
    return d !== undefined && d !== JSON.stringify(t.options, null, 2);
  }

  protected edit(name: string, text: string): void {
    this.drafts.update((m) => ({ ...m, [name]: text }));
    this.errors.update((m) => ({ ...m, [name]: '' }));
  }

  protected async save(t: TargetSummary): Promise<void> {
    const parsed = parseOptionsJson(this.textFor(t));
    if (parsed.error) {
      this.errors.update((m) => ({ ...m, [t.name]: parsed.error! }));
      return;
    }
    const cfg = this.store.project()!.config;
    const next: ProjectConfig = {
      ...cfg,
      targets: { ...cfg.targets, [t.name]: { ...cfg.targets[t.name], options: parsed.value } },
    };
    if (await this.store.saveConfig(next)) {
      this.drafts.update((m) => {
        const { [t.name]: _drop, ...rest } = m;
        return rest;
      });
      this.toasts.success(`Saved options of '${t.name}'.`);
    }
  }
}
