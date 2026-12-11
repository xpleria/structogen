import { Injectable, inject, signal } from '@angular/core';
import type { ProjectConfig, ProjectInfo } from '@xpleria/structogen-common';
import { StructogenBridge } from './bridge';
import { RecentProjectsStore } from './recent-projects';
import { ToastService } from './toast.service';

export type Section = 'schemas' | 'targets' | 'templates' | 'output';

export interface TemplateChange {
  set: string;
  /** Increments on every save so identical consecutive saves still notify. */
  rev: number;
}

/** The open project and workspace navigation. */
@Injectable({ providedIn: 'root' })
export class ProjectStore {
  private readonly bridge = inject(StructogenBridge);
  private readonly toasts = inject(ToastService);
  private readonly recent = inject(RecentProjectsStore);
  private rev = 0;

  readonly project = signal<ProjectInfo | null>(null);
  readonly section = signal<Section>('schemas');
  readonly busy = signal(false);
  /** Set whenever a template is saved/reverted/ejected; the Output store reacts. */
  readonly templateChange = signal<TemplateChange | null>(null);

  async open(projectFile: string): Promise<boolean> {
    return this.adopt(await this.run(() => this.bridge.api.loadProject(projectFile)));
  }

  async create(projectDir: string, targets: string[]): Promise<boolean> {
    return this.adopt(await this.run(() => this.bridge.api.createProject(projectDir, targets)));
  }

  /** Saves a new config and replaces the project info with the returned one. */
  async saveConfig(config: ProjectConfig): Promise<boolean> {
    const p = this.project();
    if (!p) return false;
    const info = await this.run(() => this.bridge.api.saveProject(p.projectFile, config));
    if (!info) return false;
    this.project.set(info);
    return true;
  }

  async refresh(): Promise<void> {
    const p = this.project();
    if (p) await this.open(p.projectFile);
  }

  close(): void {
    this.project.set(null);
    this.section.set('schemas');
    this.templateChange.set(null);
  }

  notifyTemplateChanged(set: string): void {
    this.templateChange.set({ set, rev: ++this.rev });
  }

  private adopt(info: ProjectInfo | undefined): boolean {
    if (!info) return false;
    this.project.set(info);
    this.section.set('schemas');
    this.recent.add(info.projectFile);
    return true;
  }

  private async run<T>(call: () => Promise<T>): Promise<T | undefined> {
    this.busy.set(true);
    try {
      return await this.toasts.attempt(call);
    } finally {
      this.busy.set(false);
    }
  }
}
