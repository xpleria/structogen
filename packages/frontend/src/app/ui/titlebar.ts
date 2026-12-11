import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { StructogenBridge } from '../core/bridge';
import { ProjectStore } from '../core/project.store';

/** Custom window controls; only rendered when the real Electron bridge exists. */
@Component({
  selector: 'app-titlebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="titlebar" (dblclick)="bridge.api.toggleMaximize()">
      <span class="titlebar__title">Structogen @if (title(); as t) { <span class="muted">— {{ t }}</span> }</span>
      <span class="spacer"></span>
      <div class="titlebar__buttons">
        <button type="button" aria-label="Minimize" (click)="bridge.api.minimizeWindow()">&#x2014;</button>
        <button type="button" [attr.aria-label]="maximized() ? 'Restore' : 'Maximize'" (click)="bridge.api.toggleMaximize()">
          {{ maximized() ? '❐' : '☐' }}
        </button>
        <button type="button" class="close" aria-label="Close" (click)="bridge.api.closeWindow()">✕</button>
      </div>
    </header>
  `,
})
export class Titlebar {
  protected readonly bridge = inject(StructogenBridge);
  private readonly project = inject(ProjectStore);
  protected readonly maximized = signal(false);

  constructor() {
    const off = this.bridge.api.onMaximizeChange((m) => this.maximized.set(m));
    inject(DestroyRef).onDestroy(off);
  }

  protected title(): string | null {
    const dir = this.project.project()?.projectDir;
    return dir ? (dir.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? null) : null;
  }
}
