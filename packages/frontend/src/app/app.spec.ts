import { TestBed } from '@angular/core/testing';
import { setupWithMock } from '../testing/helpers';
import { App } from './app';
import { DEMO_PROJECT_FILE } from './core/mock-data';
import { ProjectStore } from './core/project.store';

describe('App shell (mock bridge)', () => {
  it('shows the start screen without a custom title bar in browser mode', async () => {
    setupWithMock();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-start')).toBeTruthy();
    expect(el.querySelector('app-titlebar')).toBeNull();
    expect(el.textContent).toContain('New project');
  });

  it('renders the workspace and the templates screen after opening a project', async () => {
    setupWithMock();
    const fixture = TestBed.createComponent(App);
    const store = TestBed.inject(ProjectStore);
    await store.open(DEMO_PROJECT_FILE);
    store.section.set('templates');
    await fixture.whenStable();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('.badge').length).toBeGreaterThan(5);
    });
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Eject set');
    expect(text).toContain('class');
  });

  it('shows the custom title bar when the real bridge is selected', async () => {
    const real = setupWithMock().api;
    TestBed.resetTestingModule();
    const { BRIDGE_SELECTION } = await import('./core/bridge');
    TestBed.configureTestingModule({ providers: [{ provide: BRIDGE_SELECTION, useValue: { api: real, isReal: true } }] });
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-titlebar')).toBeTruthy();
  });
});
