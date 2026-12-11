import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { OutputStore } from '../core/output.store';
import { ProjectStore, type Section } from '../core/project.store';
import { TemplatesStore } from '../core/templates.store';
import { OutputView } from './output-view';
import { SchemasView } from './schemas-view';
import { TargetsView } from './targets-view';
import { TemplatesView } from './templates-view';

@Component({
  selector: 'app-workspace',
  imports: [SchemasView, TargetsView, TemplatesView, OutputView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.project(); as p) {
      <div class="workspace">
        <nav class="nav" aria-label="Project sections">
          <div class="nav__project" [title]="p.projectFile">
            <strong>{{ projectName() }}</strong>
            <span class="muted mono ellipsis">{{ p.projectDir }}</span>
          </div>
          @for (s of sections; track s.id) {
            <button type="button" class="nav__item" [class.active]="store.section() === s.id" [attr.aria-current]="store.section() === s.id ? 'page' : null" (click)="store.section.set(s.id)">
              {{ s.label }}
            </button>
          }
          <span class="spacer"></span>
          <button type="button" class="nav__item" (click)="store.close()">Close project</button>
        </nav>
        <main class="content">
          @switch (store.section()) {
            @case ('schemas') {
              <app-schemas-view />
            }
            @case ('targets') {
              <app-targets-view />
            }
            @case ('templates') {
              <app-templates-view />
            }
            @case ('output') {
              <app-output-view />
            }
          }
        </main>
      </div>
    }
  `,
})
export class Workspace {
  protected readonly store = inject(ProjectStore);

  protected readonly sections: Array<{ id: Section; label: string }> = [
    { id: 'schemas', label: 'Schemas' },
    { id: 'targets', label: 'Targets' },
    { id: 'templates', label: 'Templates' },
    { id: 'output', label: 'Output' },
  ];

  constructor() {
    inject(TemplatesStore).reset();
    inject(OutputStore).reset();
  }

  protected projectName(): string {
    const dir = this.store.project()?.projectDir ?? '';
    return dir.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? 'Project';
  }
}
