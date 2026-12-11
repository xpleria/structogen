import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { StructogenBridge } from '../core/bridge';
import { ProjectStore } from '../core/project.store';
import { RecentProjectsStore } from '../core/recent-projects';
import { ToastService } from '../core/toast.service';
import { baseName, dirName } from '../core/util';

const FALLBACK_SETS = ['csharp', 'typescript', 'javascript', 'python', 'java', 'cpp'];

@Component({
  selector: 'app-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="start">
      <header class="start__hero">
        <h1>Structogen</h1>
        <p class="muted">JSON Schema in, class files out &mdash; through templates you can view, edit and override.</p>
      </header>

      <div class="start__cols">
        <section class="card" aria-labelledby="new-h">
          <h2 id="new-h">New project</h2>
          <div class="row">
            <button type="button" (click)="pickFolder()">Choose folder…</button>
            <span class="mono ellipsis" [title]="folder() ?? ''">{{ folder() ?? 'No folder chosen' }}</span>
          </div>
          <fieldset class="targets">
            <legend>Targets</legend>
            @for (s of setNames(); track s) {
              <label class="check">
                <input type="checkbox" [checked]="chosen().includes(s)" (change)="toggle(s)" />
                {{ s }}
              </label>
            }
          </fieldset>
          <button type="button" class="primary" [disabled]="!folder() || chosen().length === 0 || store.busy()" (click)="create()">
            Create project
          </button>
        </section>

        <section class="card" aria-labelledby="open-h">
          <h2 id="open-h">Open project</h2>
          <button type="button" (click)="pickProject()" [disabled]="store.busy()">Open structogen.json…</button>

          <h3>Recent</h3>
          @if (recent.items().length === 0) {
            <p class="muted">Nothing opened yet.</p>
          } @else {
            <ul class="recent">
              @for (r of recent.items(); track r.projectFile) {
                <li>
                  <button type="button" class="link recent__open" (click)="store.open(r.projectFile)">
                    <strong>{{ projectName(r.projectFile) }}</strong>
                    <span class="mono muted ellipsis">{{ r.projectFile }}</span>
                  </button>
                  <button type="button" class="icon" aria-label="Remove from recent" (click)="recent.remove(r.projectFile)">✕</button>
                </li>
              }
            </ul>
          }
        </section>
      </div>
      @if (!bridge.isReal) {
        <p class="muted demo-note">Browser mode: running against an in-memory demo bridge (no files are touched).</p>
      }
    </div>
  `,
})
export class StartScreen implements OnInit {
  protected readonly bridge = inject(StructogenBridge);
  protected readonly store = inject(ProjectStore);
  protected readonly recent = inject(RecentProjectsStore);
  private readonly toasts = inject(ToastService);

  protected readonly folder = signal<string | null>(null);
  protected readonly setNames = signal<string[]>(FALLBACK_SETS);
  protected readonly chosen = signal<string[]>(['typescript', 'csharp']);

  async ngOnInit(): Promise<void> {
    const sets = await this.toasts.attempt(() => this.bridge.api.listTemplateSets());
    if (sets && sets.length > 0) this.setNames.set(sets.map((s) => s.name));
  }

  protected projectName(file: string): string {
    return baseName(dirName(file));
  }

  protected toggle(name: string): void {
    this.chosen.update((l) => (l.includes(name) ? l.filter((x) => x !== name) : [...l, name]));
  }

  protected async pickFolder(): Promise<void> {
    const res = await this.toasts.attempt(() =>
      this.bridge.api.showOpenDialog({ title: 'Choose project folder', properties: ['openDirectory', 'createDirectory'] }),
    );
    if (res?.[0]) this.folder.set(res[0]);
  }

  protected async create(): Promise<void> {
    const dir = this.folder();
    if (dir) await this.store.create(dir, this.chosen());
  }

  protected async pickProject(): Promise<void> {
    const res = await this.toasts.attempt(() =>
      this.bridge.api.showOpenDialog({
        title: 'Open Structogen project',
        filters: [{ name: 'Structogen project', extensions: ['json'] }],
        properties: ['openFile'],
      }),
    );
    if (res?.[0]) await this.store.open(res[0]);
  }
}
