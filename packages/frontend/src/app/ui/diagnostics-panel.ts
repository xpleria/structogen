import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Diagnostic } from '@xpleria/structogen-common';
import { formatDiagnostic, sortDiagnostics } from '../core/util';

@Component({
  selector: 'app-diagnostics',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="diag" aria-label="Diagnostics">
      <header class="diag__head">
        <strong>Diagnostics</strong>
        <span class="muted">{{ views().length }} item(s)</span>
      </header>
      @if (views().length === 0) {
        <p class="muted pad">{{ emptyText() }}</p>
      } @else {
        <ul class="diag__list">
          @for (d of views(); track $index) {
            <li class="diag__row" [attr.data-severity]="d.severity">
              <span class="diag__icon" [attr.aria-label]="d.severity">{{ d.icon }}</span>
              <code class="diag__code">{{ d.code }}</code>
              @if (d.location) {
                <span class="diag__loc mono">{{ d.location }}</span>
              }
              <span class="diag__msg">{{ d.message }}</span>
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class DiagnosticsPanel {
  readonly diagnostics = input<readonly Diagnostic[]>([]);
  readonly emptyText = input('No diagnostics.');
  protected readonly views = computed(() => sortDiagnostics(this.diagnostics()).map(formatDiagnostic));
}
