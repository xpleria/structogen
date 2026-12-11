import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { TemplatesStore } from '../core/templates.store';
import { ProjectStore } from '../core/project.store';
import { CheatSheet } from './cheat-sheet';
import { CodeEditor } from './code-editor';

@Component({
  selector: 'app-templates-view',
  imports: [CodeEditor, CheatSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="templates">
      <aside class="list" aria-label="Template sets">
        <h3>Template sets</h3>
        <ul>
          @for (s of store.sets(); track s.name) {
            <li>
              <button type="button" class="list__item" [class.active]="s.name === store.selectedSet()" (click)="store.selectSet(s.name)">
                <span>{{ s.displayName ?? s.name }}</span>
                <span class="badges">
                  @for (l of s.layers; track l) {
                    <span class="badge" [attr.data-layer]="l">{{ l }}</span>
                  }
                </span>
              </button>
            </li>
          }
        </ul>
      </aside>

      <section class="pane templates__main">
        @if (store.details(); as d) {
          <div class="pane__bar">
            <strong>{{ d.name }}</strong>
            <span class="spacer"></span>
            <button type="button" (click)="store.eject()" [disabled]="store.busy()" title="Copy this set's files into the project templates folder">
              Eject set
            </button>
          </div>

          @if (store.lastEject(); as ej) {
            <p class="notice" role="status">
              Ejected '{{ ej.set }}': {{ ej.written.length }} written, {{ ej.skipped.length }} skipped (already in project).
            </p>
          }

          <details class="summary" open>
            <summary>Manifest summary</summary>
            <div class="summary__cols">
              <table class="table">
                <caption>Outputs</caption>
                <thead>
                  <tr><th>Template</th><th>For</th><th>Path</th></tr>
                </thead>
                <tbody>
                  @for (o of store.outputs(); track $index) {
                    <tr>
                      <td class="mono">{{ o.template }}</td>
                      <td>{{ o.for }}</td>
                      <td class="mono">{{ o.path }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="3" class="muted">No outputs declared.</td></tr>
                  }
                </tbody>
              </table>
              <table class="table">
                <caption>Options</caption>
                <thead>
                  <tr><th>Key</th><th>Value</th></tr>
                </thead>
                <tbody>
                  @for (o of store.options(); track o.key) {
                    <tr>
                      <td class="mono">{{ o.key }}</td>
                      <td class="mono">{{ o.value }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="2" class="muted">No options.</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </details>

          <div class="templates__edit">
            <ul class="files" aria-label="Template files">
              @for (t of store.templateRows(); track t.name) {
                <li>
                  <button type="button" class="list__item" [class.active]="t.name === store.selectedTemplate()" (click)="store.selectTemplate(t.name)">
                    <span class="mono">{{ t.name }}@if (t.dirty) {<span class="dirty" title="Unsaved changes"> ●</span>}</span>
                    <span class="badge" [attr.data-layer]="t.origin">{{ t.origin }}</span>
                  </button>
                </li>
              }
            </ul>

            <div class="editor-pane">
              @if (store.selectedTemplate(); as tpl) {
                <div class="pane__bar">
                  <span class="mono">{{ tpl }}.liquid</span>
                  @if (store.selectedOrigin(); as o) {
                    <span class="badge" [attr.data-layer]="o">{{ o }}</span>
                  }
                  <span class="spacer"></span>
                  @if (store.selectedOrigin() === 'project') {
                    <button type="button" (click)="store.revert()" [disabled]="store.busy()">Revert to built-in</button>
                  }
                  <button type="button" (click)="store.discardDraft()" [disabled]="!store.dirty()">Discard</button>
                  <button type="button" class="primary" (click)="store.save()" [disabled]="!store.dirty() || store.busy()">Save</button>
                </div>
                @if (store.savesAsOverride()) {
                  <p class="hint">
                    This file comes from the {{ store.selectedOrigin() }} layer. Saving creates a project override in
                    <span class="mono">{{ overrideDir() }}</span>; revert deletes it.
                  </p>
                }
                <app-code-editor [content]="store.content()" [label]="tpl + '.liquid'" (contentChange)="store.setDraft($event)" (save)="store.save()" />
              } @else {
                <p class="muted pad">Select a template.</p>
              }
            </div>
          </div>

          <app-cheat-sheet />
        } @else {
          <p class="muted pad">Select a template set.</p>
        }
      </section>
    </div>
  `,
})
export class TemplatesView implements OnInit {
  protected readonly store = inject(TemplatesStore);
  private readonly project = inject(ProjectStore);

  ngOnInit(): void {
    void this.store.load();
  }

  protected overrideDir(): string {
    const dir = this.project.project()?.templateDirs[0] ?? 'templates';
    return `${dir}/${this.store.selectedSet() ?? ''}/`.replace(/\\/g, '/');
  }
}
