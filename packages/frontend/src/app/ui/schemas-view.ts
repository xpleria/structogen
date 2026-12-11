import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { Diagnostic } from '@xpleria/structogen-common';
import { StructogenBridge } from '../core/bridge';
import { ProjectStore } from '../core/project.store';
import { ToastService } from '../core/toast.service';
import { relativeTo } from '../core/util';
import { DiagnosticsPanel } from './diagnostics-panel';

@Component({
  selector: 'app-schemas-view',
  imports: [DiagnosticsPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="split">
      <aside class="list" aria-label="Schema files">
        <h3>Schemas</h3>
        @if (files().length === 0) {
          <p class="muted pad">No files match the project's schema globs.</p>
        }
        <ul>
          @for (f of files(); track f.abs) {
            <li>
              <button type="button" class="list__item" [class.active]="f.abs === selected()" (click)="select(f.abs)">{{ f.rel }}</button>
            </li>
          }
        </ul>
      </aside>
      <section class="pane">
        <div class="pane__bar">
          <strong class="mono">{{ selectedRel() ?? 'Select a schema' }}</strong>
          <span class="spacer"></span>
          <button type="button" (click)="validate()" [disabled]="validating()">{{ validating() ? 'Validating…' : 'Validate' }}</button>
        </div>
        <pre class="code mono" tabindex="0">{{ content() }}</pre>
        @if (validated()) {
          <app-diagnostics [diagnostics]="diagnostics()" emptyText="No problems found." />
        }
      </section>
    </div>
  `,
})
export class SchemasView {
  private readonly bridge = inject(StructogenBridge);
  private readonly store = inject(ProjectStore);
  private readonly toasts = inject(ToastService);

  protected readonly selected = signal<string | null>(null);
  protected readonly content = signal('');
  protected readonly diagnostics = signal<Diagnostic[]>([]);
  protected readonly validated = signal(false);
  protected readonly validating = signal(false);

  protected readonly files = computed(() => {
    const p = this.store.project();
    return (p?.schemaFiles ?? []).map((abs) => ({ abs, rel: relativeTo(p!.projectDir, abs) }));
  });
  protected readonly selectedRel = computed(() => this.files().find((f) => f.abs === this.selected())?.rel ?? null);

  constructor() {
    const first = this.files()[0];
    if (first) void this.select(first.abs);
    const pd = this.store.project()?.diagnostics ?? [];
    if (pd.length) {
      this.diagnostics.set(pd);
      this.validated.set(true);
    }
  }

  protected async select(path: string): Promise<void> {
    this.selected.set(path);
    const text = await this.toasts.attempt(() => this.bridge.api.readFile(path));
    if (text !== undefined && this.selected() === path) this.content.set(text);
  }

  protected async validate(): Promise<void> {
    const p = this.store.project();
    if (!p) return;
    this.validating.set(true);
    try {
      const d = await this.toasts.attempt(() => this.bridge.api.validate({ projectFile: p.projectFile }));
      if (d) {
        this.diagnostics.set(d);
        this.validated.set(true);
      }
    } finally {
      this.validating.set(false);
    }
  }
}
