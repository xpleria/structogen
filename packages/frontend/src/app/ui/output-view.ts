import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { OutputStore } from '../core/output.store';
import { DiagnosticsPanel } from './diagnostics-panel';

@Component({
  selector: 'app-output-view',
  imports: [DiagnosticsPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="output">
      <div class="pane__bar output__bar">
        <fieldset class="targets targets--inline">
          <legend class="sr-only">Targets</legend>
          @for (t of store.availableTargets(); track t.name) {
            <label class="check">
              <input type="checkbox" [checked]="store.isTargetSelected(t.name)" (change)="store.toggleTarget(t.name)" />
              {{ t.name }}
            </label>
          }
        </fieldset>
        <span class="spacer"></span>
        <button type="button" (click)="store.preview()" [disabled]="store.busy()">Preview</button>
        <button type="button" (click)="store.check()" [disabled]="store.busy()" title="Report files that differ from disk">Check</button>
        <button type="button" class="primary" (click)="store.generate()" [disabled]="store.busy()">Generate</button>
      </div>

      @if (store.writtenCount() !== null) {
        <p class="notice" role="status">Generated: {{ store.writtenCount() }} file(s) written.</p>
      }
      @if (store.staleFiles(); as stale) {
        @if (stale.length === 0) {
          <p class="notice" role="status">Check: all files are up to date.</p>
        } @else {
          <div class="notice notice--warn" role="status">
            Check: {{ stale.length }} stale file(s):
            <ul class="mono">
              @for (s of stale; track s) {
                <li>{{ s }}</li>
              }
            </ul>
          </div>
        }
      }
      @if (store.liveRefreshes() > 0 && store.mode() === 'preview') {
        <p class="muted live">Live preview refreshed {{ store.liveRefreshes() }}× after template changes.</p>
      }

      <div class="output__body">
        <nav class="tree" aria-label="Generated files">
          @for (n of store.flatTree(); track n.node.path) {
            @if (n.node.isDir) {
              <button type="button" class="tree__item tree__dir" [style.padding-left.rem]="0.5 + n.depth * 0.9" (click)="store.toggleFolder(n.node.path)">
                {{ store.collapsed().has(n.node.path) ? '▸' : '▾' }} {{ n.node.name }}
              </button>
            } @else {
              <button
                type="button"
                class="tree__item"
                [class.active]="n.node.path === store.selectedPath()"
                [style.padding-left.rem]="0.5 + n.depth * 0.9"
                (click)="store.selectFile(n.node.path)"
              >
                {{ n.node.name }}
              </button>
            }
          } @empty {
            <p class="muted pad">Run Preview to see the generated files.</p>
          }
        </nav>
        <div class="pane">
          @if (store.selectedFile(); as f) {
            <div class="pane__bar">
              <span class="mono">{{ f.path }}</span>
              @if (f.templateSet) {
                <span class="muted">from {{ f.templateSet }}/{{ f.template }}</span>
              }
            </div>
            <pre class="code mono" tabindex="0">{{ f.content }}</pre>
          } @else {
            <p class="muted pad">No file selected.</p>
          }
        </div>
      </div>

      @if (store.result()) {
        <app-diagnostics [diagnostics]="store.diagnostics()" emptyText="No diagnostics." />
      }
    </div>
  `,
})
export class OutputView {
  protected readonly store = inject(OutputStore);
}
