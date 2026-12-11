import { Injectable, InjectionToken, inject } from '@angular/core';
import type { StructogenApi } from '@xpleria/structogen-common';
import { MockStructogenApi } from './mock-api';

declare global {
  interface Window {
    /** Exposed by the Electron preload script. Absent in a plain browser. */
    structogen?: StructogenApi;
  }
}

export interface BridgeSelection {
  api: StructogenApi;
  /** True when the Electron preload bridge is in use. */
  isReal: boolean;
}

/** Chooses the real preload bridge when present, otherwise an in-memory mock. */
export function selectBridge(win: { structogen?: StructogenApi } | undefined, mockLatencyMs = 60): BridgeSelection {
  const real = win?.structogen;
  if (real) return { api: real, isReal: true };
  return { api: new MockStructogenApi({ latencyMs: mockLatencyMs }), isReal: false };
}

/** Override in tests / bootstrap to inject a specific selection. */
export const BRIDGE_SELECTION = new InjectionToken<BridgeSelection>('BRIDGE_SELECTION', {
  providedIn: 'root',
  factory: () => selectBridge(typeof window === 'undefined' ? undefined : window),
});

/**
 * The only way the renderer touches `window.structogen`. Components and stores
 * use `bridge.api`; `bridge.isReal` tells the shell whether to draw its own
 * title bar (Electron) or to run against demo data (browser).
 */
@Injectable({ providedIn: 'root' })
export class StructogenBridge {
  private readonly selection = inject(BRIDGE_SELECTION);

  get api(): StructogenApi {
    return this.selection.api;
  }
  get isReal(): boolean {
    return this.selection.isReal;
  }
}
