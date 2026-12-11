import { Injectable, signal } from '@angular/core';

export type ToastKind = 'error' | 'success' | 'info';

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  readonly toasts = signal<Toast[]>([]);

  show(kind: ToastKind, message: string, autoDismissMs = kind === 'error' ? 0 : 4000): number {
    const id = this.nextId++;
    this.toasts.update((l) => [...l, { id, kind, message }]);
    if (autoDismissMs > 0) this.timers.set(id, setTimeout(() => this.dismiss(id), autoDismissMs));
    return id;
  }

  error(e: unknown): void {
    this.show('error', errorMessage(e));
  }
  success(message: string): void {
    this.show('success', message);
  }
  info(message: string): void {
    this.show('info', message);
  }

  dismiss(id: number): void {
    const t = this.timers.get(id);
    if (t) clearTimeout(t);
    this.timers.delete(id);
    this.toasts.update((l) => l.filter((x) => x.id !== id));
  }

  /** Awaits a bridge call; on rejection shows a toast and resolves `undefined`. */
  async attempt<T>(call: Promise<T> | (() => Promise<T>)): Promise<T | undefined> {
    try {
      return await (typeof call === 'function' ? call() : call);
    } catch (e) {
      this.error(e);
      return undefined;
    }
  }
}
