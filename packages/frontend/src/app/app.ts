import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { StructogenBridge } from './core/bridge';
import { ProjectStore } from './core/project.store';
import { StartScreen } from './ui/start-screen';
import { Titlebar } from './ui/titlebar';
import { Toasts } from './ui/toasts';
import { Workspace } from './ui/workspace';

@Component({
  selector: 'app-root',
  imports: [Titlebar, StartScreen, Workspace, Toasts],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="shell">
      @if (bridge.isReal) {
        <app-titlebar />
      }
      <div class="shell__body">
        @if (project.project()) {
          <app-workspace />
        } @else {
          <app-start />
        }
      </div>
      <app-toasts />
    </div>
  `,
})
export class App {
  protected readonly bridge = inject(StructogenBridge);
  protected readonly project = inject(ProjectStore);
}
