import { TestBed } from '@angular/core/testing';
import type { StructogenApi } from '@xpleria/structogen-common';
import { BRIDGE_SELECTION, StructogenBridge, selectBridge } from './bridge';
import { MockStructogenApi } from './mock-api';

describe('bridge selection', () => {
  it('uses window.structogen when present', () => {
    const real = { marker: 'real' } as unknown as StructogenApi;
    const sel = selectBridge({ structogen: real });
    expect(sel.isReal).toBe(true);
    expect(sel.api).toBe(real);
  });

  it('falls back to the in-memory mock without window.structogen', () => {
    const sel = selectBridge({});
    expect(sel.isReal).toBe(false);
    expect(sel.api).toBeInstanceOf(MockStructogenApi);
    expect(selectBridge(undefined).isReal).toBe(false);
  });

  it('StructogenBridge exposes the injected selection', () => {
    const real = { marker: 'real' } as unknown as StructogenApi;
    TestBed.configureTestingModule({ providers: [{ provide: BRIDGE_SELECTION, useValue: { api: real, isReal: true } }] });
    const bridge = TestBed.inject(StructogenBridge);
    expect(bridge.isReal).toBe(true);
    expect(bridge.api).toBe(real);
  });

  it('defaults to the mock under jsdom (no preload bridge)', () => {
    TestBed.configureTestingModule({});
    expect(TestBed.inject(StructogenBridge).isReal).toBe(false);
  });

  it('picks window.structogen at injection time when it exists', () => {
    const real = { marker: 'real' } as unknown as StructogenApi;
    const w = window as unknown as { structogen?: StructogenApi };
    w.structogen = real;
    try {
      TestBed.configureTestingModule({});
      expect(TestBed.inject(StructogenBridge).api).toBe(real);
    } finally {
      delete w.structogen;
    }
  });
});
