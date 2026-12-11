import { TestBed } from '@angular/core/testing';
import type { StructogenApi } from '@xpleria/structogen-common';
import { BRIDGE_SELECTION } from '../app/core/bridge';
import { MockStructogenApi } from '../app/core/mock-api';
import { RECENT_STORAGE } from '../app/core/recent-projects';

export function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

/** Configures TestBed with a zero-latency mock bridge and in-memory recent storage. */
export function setupWithMock<T extends StructogenApi = MockStructogenApi>(api?: T): { api: T; storage: ReturnType<typeof memoryStorage> } {
  const a = (api ?? new MockStructogenApi()) as T;
  const storage = memoryStorage();
  TestBed.configureTestingModule({
    providers: [
      { provide: BRIDGE_SELECTION, useValue: { api: a, isReal: false } },
      { provide: RECENT_STORAGE, useValue: storage },
    ],
  });
  return { api: a, storage };
}
