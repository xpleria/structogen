import { TestBed } from '@angular/core/testing';
import { setupWithMock } from '../../testing/helpers';
import { DEMO_PROJECT_FILE } from './mock-data';
import { OutputStore } from './output.store';
import { ProjectStore } from './project.store';
import { RECENT_KEY, RECENT_LIMIT, RecentProjectsStore } from './recent-projects';
import { TemplatesStore } from './templates.store';
import { ToastService } from './toast.service';

describe('RecentProjectsStore', () => {
  it('keeps most recent first, dedupes and caps at 8', () => {
    const { storage } = setupWithMock();
    const s = TestBed.inject(RecentProjectsStore);
    for (let i = 0; i < 10; i++) s.add(`/p/${i}/structogen.json`, i);
    expect(s.items()).toHaveLength(RECENT_LIMIT);
    expect(s.items()[0]!.projectFile).toBe('/p/9/structogen.json');
    s.add('/p/5/structogen.json', 99);
    expect(s.items()[0]!.projectFile).toBe('/p/5/structogen.json');
    expect(s.items().filter((r) => r.projectFile === '/p/5/structogen.json')).toHaveLength(1);
    expect(JSON.parse(storage.data.get(RECENT_KEY)!)).toHaveLength(RECENT_LIMIT);
  });

  it('persists, reloads, removes and ignores corrupt storage', () => {
    const { storage } = setupWithMock();
    TestBed.inject(RecentProjectsStore).add('/a/structogen.json');
    expect(JSON.parse(storage.data.get(RECENT_KEY)!)[0].projectFile).toBe('/a/structogen.json');

    storage.data.set(RECENT_KEY, '{not json');
    TestBed.resetTestingModule();
    const again = setupWithMock();
    again.storage.data.set(RECENT_KEY, '{not json');
    expect(TestBed.inject(RecentProjectsStore).items()).toEqual([]);

    TestBed.resetTestingModule();
    const third = setupWithMock();
    third.storage.data.set(RECENT_KEY, JSON.stringify([{ projectFile: '/z', openedAt: 1 }, { bad: true }]));
    const s = TestBed.inject(RecentProjectsStore);
    expect(s.items().map((r) => r.projectFile)).toEqual(['/z']);
    s.remove('/z');
    expect(s.items()).toEqual([]);
  });
});

describe('ProjectStore', () => {
  it('opens a project, records it as recent and closes', async () => {
    setupWithMock();
    const p = TestBed.inject(ProjectStore);
    expect(await p.open(DEMO_PROJECT_FILE)).toBe(true);
    expect(p.project()!.targets).toHaveLength(3);
    expect(TestBed.inject(RecentProjectsStore).items()[0]!.projectFile).toBe(DEMO_PROJECT_FILE);
    p.close();
    expect(p.project()).toBeNull();
  });

  it('shows a toast when the bridge rejects', async () => {
    setupWithMock();
    const p = TestBed.inject(ProjectStore);
    expect(await p.open('/missing/structogen.json')).toBe(false);
    const toasts = TestBed.inject(ToastService).toasts();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]!.kind).toBe('error');
    expect(toasts[0]!.message).toMatch(/not found/i);
    TestBed.inject(ToastService).dismiss(toasts[0]!.id);
    expect(TestBed.inject(ToastService).toasts()).toHaveLength(0);
  });

  it('creates a project and saves config', async () => {
    setupWithMock();
    const p = TestBed.inject(ProjectStore);
    await p.create('/demo/x', ['java']);
    expect(p.project()!.targets.map((t) => t.name)).toEqual(['java']);
    await p.saveConfig({ ...p.project()!.config, targets: { java: { options: { package: 'a.b' } } } });
    expect(p.project()!.targets[0]!.options).toEqual({ package: 'a.b' });
  });
});

describe('TemplatesStore', () => {
  async function ready() {
    const { api } = setupWithMock();
    await TestBed.inject(ProjectStore).open(DEMO_PROJECT_FILE);
    const store = TestBed.inject(TemplatesStore);
    await store.load();
    return { api, store };
  }

  it('loads sets, selects the first set and its class template', async () => {
    const { store } = await ready();
    expect(store.sets()).toHaveLength(6);
    expect(store.selectedSet()).toBe('csharp');
    expect(store.selectedTemplate()).toBe('class');
    expect(store.outputs().map((o) => o.template)).toEqual(['class', 'enum']);
    expect(store.options().find((o) => o.key === 'namespace')!.value).toBe('"Generated"');
    expect(store.templateRows().map((r) => r.name)).toContain('partials/doc-comment');
    expect(store.selectedOrigin()).toBe('plugin');
    expect(store.savesAsOverride()).toBe(true);
  });

  it('tracks drafts per file without losing them on switch', async () => {
    const { store } = await ready();
    store.setDraft('edited');
    expect(store.dirty()).toBe(true);
    expect(store.templateRows().find((r) => r.name === 'class')!.dirty).toBe(true);
    store.selectTemplate('enum');
    expect(store.dirty()).toBe(false);
    store.selectTemplate('class');
    expect(store.content()).toBe('edited');
    store.discardDraft();
    expect(store.dirty()).toBe(false);
  });

  it('saving a non-project template creates a project override (badge becomes project)', async () => {
    const { store, api } = await ready();
    store.setDraft('// my class');
    expect(await store.save()).toBe(true);
    expect(store.selectedOrigin()).toBe('project');
    expect(store.templateRows().find((r) => r.name === 'class')!.origin).toBe('project');
    expect(store.sets().find((s) => s.name === 'csharp')!.layers[0]).toBe('project');
    expect(store.dirty()).toBe(false);
    expect(store.content()).toBe('// my class');
    expect(store.savesAsOverride()).toBe(false);
    expect((await api.getTemplateSet('csharp', DEMO_PROJECT_FILE)).templates['class']).toBe('// my class');
    expect(TestBed.inject(ToastService).toasts().some((t) => /project override/.test(t.message))).toBe(true);
  });

  it('revert removes the project copy and restores the built-in source', async () => {
    const { store } = await ready();
    const builtin = store.original();
    store.setDraft('x');
    await store.save();
    expect(store.selectedOrigin()).toBe('project');
    expect(await store.revert()).toBe(true);
    expect(store.selectedOrigin()).toBe('plugin');
    expect(store.original()).toBe(builtin);
    expect(await store.revert()).toBe(false);
  });

  it('eject reports written and skipped', async () => {
    const { store } = await ready();
    store.setDraft('mine');
    await store.save();
    const res = await store.eject();
    expect(res!.skipped.some((s) => s.endsWith('csharp/class.liquid'))).toBe(true);
    expect(res!.written.length).toBeGreaterThan(0);
    expect(store.lastEject()!.set).toBe('csharp');
    expect(store.templateRows().every((r) => r.origin === 'project')).toBe(true);
  });

  it('notifies the project store so the output can refresh', async () => {
    const { store } = await ready();
    const project = TestBed.inject(ProjectStore);
    store.setDraft('a');
    await store.save();
    expect(project.templateChange()).toEqual({ set: 'csharp', rev: 1 });
    store.setDraft('b');
    await store.save();
    expect(project.templateChange()!.rev).toBe(2);
  });

  it('surfaces save failures as toasts and keeps the draft', async () => {
    const { store, api } = await ready();
    api.saveProjectTemplate = () => Promise.reject(new Error('disk full'));
    store.setDraft('keep me');
    expect(await store.save()).toBe(false);
    expect(store.content()).toBe('keep me');
    expect(TestBed.inject(ToastService).toasts().map((t) => t.message)).toContain('disk full');
  });
});

describe('OutputStore', () => {
  async function ready() {
    const { api } = setupWithMock();
    const project = TestBed.inject(ProjectStore);
    await project.open(DEMO_PROJECT_FILE);
    return { api, project, output: TestBed.inject(OutputStore) };
  }

  it('defaults to all targets and toggles', async () => {
    const { output } = await ready();
    expect(output.targets()).toEqual(['csharp', 'typescript', 'python']);
    output.toggleTarget('python');
    expect(output.targets()).toEqual(['csharp', 'typescript']);
    output.toggleTarget('python');
    expect(output.isTargetSelected('python')).toBe(true);
  });

  it('previews: builds the tree from result paths and selects the first file', async () => {
    const { output } = await ready();
    output.toggleTarget('typescript');
    output.toggleTarget('python');
    await output.preview();
    expect(output.mode()).toBe('preview');
    expect(output.files().length).toBeGreaterThan(0);
    expect(output.tree().map((n) => n.name)).toEqual(['generated/csharp']);
    expect(output.selectedFile()!.path).toBe('generated/csharp/Order.cs');
    output.selectFile('generated/csharp/User.cs');
    expect(output.selectedFile()!.content).toContain('class User');
    expect(output.flatTree()[0]!.node.isDir).toBe(true);
    output.toggleFolder('generated/csharp');
    expect(output.flatTree()).toHaveLength(1);
  });

  it('generate reports written count; check reports stale files', async () => {
    const { output, api } = await ready();
    await output.generate();
    expect(output.writtenCount()).toBeGreaterThan(0);
    expect(output.staleFiles()).toBeNull();
    await output.check();
    expect(output.staleFiles()).toEqual([]);
    await api.saveProjectTemplate(DEMO_PROJECT_FILE, 'python', 'header', '# x\n');
    await output.check();
    expect(output.staleFiles()!.length).toBeGreaterThan(0);
    expect(output.writtenCount()).toBeNull();
  });

  it('sorts diagnostics (errors first) and shows template errors', async () => {
    const { output, api } = await ready();
    await api.saveProjectTemplate(DEMO_PROJECT_FILE, 'csharp', 'enum', '{{ broken');
    await output.preview();
    expect(output.diagnostics()[0]!.code).toBe('SG3001');
    expect(output.result()!.success).toBe(false);
  });

  it('refreshes the preview when a template of a previewed set is saved (live preview)', async () => {
    const { output, project } = await ready();
    const templates = TestBed.inject(TemplatesStore);
    await templates.load();
    await output.preview();
    expect(output.liveRefreshes()).toBe(0);
    templates.setDraft('// LIVE {{ type.names.type }}\n');
    await templates.save();
    TestBed.tick();
    await vi.waitFor(() => expect(output.liveRefreshes()).toBe(1));
    await vi.waitFor(() => expect(output.files().find((f) => f.path.endsWith('User.cs'))?.content).toContain('// LIVE User'));
    void project;
  });

  it('does not refresh for sets that are not previewed or before any preview', async () => {
    const { output } = await ready();
    await output.onTemplateChanged({ set: 'csharp', rev: 1 });
    expect(output.liveRefreshes()).toBe(0);
    output.toggleTarget('csharp');
    await output.preview();
    await output.onTemplateChanged({ set: 'csharp', rev: 2 });
    expect(output.liveRefreshes()).toBe(0);
    await output.onTemplateChanged({ set: 'python', rev: 3 });
    expect(output.liveRefreshes()).toBe(1);
  });

  it('asks to select a target when none is chosen', async () => {
    const { output } = await ready();
    for (const t of ['csharp', 'typescript', 'python']) output.toggleTarget(t);
    await output.preview();
    expect(output.result()).toBeNull();
    expect(TestBed.inject(ToastService).toasts().some((t) => /target/.test(t.message))).toBe(true);
  });
});
