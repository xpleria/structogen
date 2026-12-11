import { Injectable, InjectionToken, inject, signal } from '@angular/core';

export interface RecentProject {
  projectFile: string;
  /** Epoch ms of last open. */
  openedAt: number;
}

export const RECENT_LIMIT = 8;
export const RECENT_KEY = 'structogen.recentProjects';

export const RECENT_STORAGE = new InjectionToken<Pick<Storage, 'getItem' | 'setItem'> | null>('RECENT_STORAGE', {
  providedIn: 'root',
  factory: () => {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  },
});

/** Most-recent-first list of opened projects, persisted in localStorage (max 8). */
@Injectable({ providedIn: 'root' })
export class RecentProjectsStore {
  private readonly storage = inject(RECENT_STORAGE);
  readonly items = signal<RecentProject[]>(this.read());

  add(projectFile: string, now = Date.now()): void {
    const rest = this.items().filter((r) => r.projectFile !== projectFile);
    this.commit([{ projectFile, openedAt: now }, ...rest].slice(0, RECENT_LIMIT));
  }

  remove(projectFile: string): void {
    this.commit(this.items().filter((r) => r.projectFile !== projectFile));
  }

  clear(): void {
    this.commit([]);
  }

  private commit(list: RecentProject[]): void {
    this.items.set(list);
    try {
      this.storage?.setItem(RECENT_KEY, JSON.stringify(list));
    } catch {
      /* storage full or unavailable: keep the in-memory list */
    }
  }

  private read(): RecentProject[] {
    try {
      const raw = this.storage?.getItem(RECENT_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((r): r is RecentProject => !!r && typeof r.projectFile === 'string' && typeof r.openedAt === 'number')
        .slice(0, RECENT_LIMIT);
    } catch {
      return [];
    }
  }
}
