import { MockStructogenApi, applyCase, miniRender, MiniRenderError } from './mock-api';
import { DEMO_PROJECT_FILE } from './mock-data';

const PF = DEMO_PROJECT_FILE;

describe('MockStructogenApi', () => {
  let api: MockStructogenApi;
  beforeEach(() => (api = new MockStructogenApi()));

  it('loads the demo project with 2 schemas and 3 targets', async () => {
    const p = await api.loadProject(PF);
    expect(p.schemaFiles.map((f) => f.split('/').pop())).toEqual(['order.json', 'user.json']);
    expect(p.targets.map((t) => t.name)).toEqual(['csharp', 'typescript', 'python']);
    expect(p.targets[1]!.outputDir).toBe('/demo/acme-models/web/src/models');
    await expect(api.loadProject('/nope/structogen.json')).rejects.toThrow(/not found/i);
  });

  it('lists the six built-in sets with layers', async () => {
    const sets = await api.listTemplateSets(PF);
    expect(sets.map((s) => s.name)).toEqual(['csharp', 'typescript', 'javascript', 'python', 'java', 'cpp']);
    expect(sets.find((s) => s.name === 'csharp')!.layers).toEqual(['plugin']);
    expect(sets.find((s) => s.name === 'typescript')!.layers).toEqual(['user', 'plugin']);
  });

  it('creates a project override on save and removes it on revert', async () => {
    const before = await api.getTemplateSet('csharp', PF);
    expect(before.origins['class']).toBe('plugin');
    await api.saveProjectTemplate(PF, 'csharp', 'class', 'custom');
    const after = await api.getTemplateSet('csharp', PF);
    expect(after.origins['class']).toBe('project');
    expect(after.templates['class']).toBe('custom');
    expect((await api.listTemplateSets(PF)).find((s) => s.name === 'csharp')!.layers[0]).toBe('project');
    await api.revertProjectTemplate(PF, 'csharp', 'class');
    expect((await api.getTemplateSet('csharp', PF)).origins['class']).toBe('plugin');
  });

  it('shadows user-layer files and reverts to the user layer', async () => {
    expect((await api.getTemplateSet('typescript', PF)).origins['header']).toBe('user');
    await api.saveProjectTemplate(PF, 'typescript', 'header', 'x');
    await api.revertProjectTemplate(PF, 'typescript', 'header');
    expect((await api.getTemplateSet('typescript', PF)).origins['header']).toBe('user');
  });

  it('ejects without overwriting unless forced', async () => {
    await api.saveProjectTemplate(PF, 'python', 'class', 'mine');
    const r1 = await api.ejectTemplates(PF, 'python');
    expect(r1.skipped.some((s) => s.endsWith('python/class.liquid'))).toBe(true);
    expect(r1.written.some((s) => s.endsWith('python/enum.liquid'))).toBe(true);
    expect(r1.written.some((s) => s.endsWith('python/template-set.json'))).toBe(true);
    expect((await api.getTemplateSet('python', PF)).templates['class']).toBe('mine');
    const r2 = await api.ejectTemplates(PF, 'python', ['class'], true);
    expect(r2.written).toHaveLength(1);
    expect((await api.getTemplateSet('python', PF)).templates['class']).toContain('@dataclass');
    await expect(api.ejectTemplates(PF, 'nope')).rejects.toThrow();
  });

  it('previews plausible files per target without writing', async () => {
    const res = await api.preview({ projectFile: PF, targets: ['csharp', 'typescript'] });
    expect(res.success).toBe(true);
    const paths = res.files!.map((f) => f.path);
    expect(paths).toContain('generated/csharp/User.cs');
    expect(paths).toContain('generated/csharp/OrderItem.cs');
    expect(paths).toContain('web/src/models/user-role.ts');
    const user = res.files!.find((f) => f.path === 'generated/csharp/User.cs')!;
    expect(user.content).toContain('namespace Acme.Models;');
    expect(user.content).toContain('public Guid Id { get; set; }');
    expect(user.content).toContain('public List<string> Tags');
    expect(await api.pathExists(`${PF.replace('structogen.json', '')}generated/csharp/User.cs`)).toBe(false);
  });

  it('preview reflects template edits (live preview basis)', async () => {
    await api.saveProjectTemplate(PF, 'typescript', 'header', '// CUSTOM {{ set.name }}\n');
    const res = await api.preview({ projectFile: PF, targets: ['typescript'] });
    expect(res.files![0]!.content.startsWith('// CUSTOM typescript')).toBe(true);
  });

  it('reports template errors as SG3001 diagnostics with line and column', async () => {
    await api.saveProjectTemplate(PF, 'python', 'class', 'line1\n{{ type.name | nope }}\n');
    const res = await api.preview({ projectFile: PF, targets: ['python'] });
    expect(res.success).toBe(false);
    const d = res.diagnostics.find((x) => x.code === 'SG3001')!;
    expect(d.severity).toBe('error');
    expect(d.line).toBe(2);
    expect(d.message).toContain('undefined filter');
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it('generate writes, check reports stale files afterwards', async () => {
    const gen = await api.generate({ projectFile: PF, targets: ['python'] });
    expect(gen.success).toBe(true);
    expect(gen.outputFiles).toContain('generated/python/user.py');
    expect((await api.generate({ projectFile: PF, targets: ['python'], check: true })).staleFiles).toEqual([]);
    await api.saveProjectTemplate(PF, 'python', 'header', '# changed\n');
    const check = await api.generate({ projectFile: PF, targets: ['python'], check: true });
    expect(check.success).toBe(false);
    expect(check.staleFiles!.length).toBeGreaterThan(0);
  });

  it('check without prior generate reports every file missing', async () => {
    const check = await api.generate({ projectFile: PF, targets: ['csharp'], check: true });
    expect(check.staleFiles).toEqual(check.outputFiles);
  });

  it('validate flags invalid JSON and missing descriptions', async () => {
    const ok = await api.validate({ projectFile: PF });
    expect(ok.some((d) => d.severity === 'warning' && d.code === 'SG1050')).toBe(true);
    await api.writeFile('/demo/acme-models/schemas/broken.json', '{ nope');
    const bad = await api.validate({ projectFile: PF });
    expect(bad.some((d) => d.severity === 'error' && d.source?.endsWith('broken.json'))).toBe(true);
  });

  it('createProject writes the file and an example schema; saveProject round-trips', async () => {
    const p = await api.createProject('/demo/fresh', ['csharp', 'java']);
    expect(Object.keys(p.config.targets)).toEqual(['csharp', 'java']);
    expect(p.schemaFiles).toEqual(['/demo/fresh/schemas/example.json']);
    const saved = await api.saveProject(p.projectFile, { ...p.config, targets: { csharp: { options: { namespace: 'X' } } } });
    expect(saved.targets).toHaveLength(1);
    expect(saved.targets[0]!.options).toEqual({ namespace: 'X' });
  });

  it('dialogs return picks suitable for the screen', async () => {
    expect((await api.showOpenDialog({ properties: ['openDirectory'] }))![0]).toMatch(/new-project/);
    expect((await api.showOpenDialog({ properties: ['openFile'] }))![0]).toBe(PF);
  });

  it('file helpers', async () => {
    await expect(api.readFile('/missing')).rejects.toThrow(/ENOENT/);
    expect(JSON.parse(await api.readFile('/demo/acme-models/schemas/user.json')).title).toBe('User');
    expect(await api.readDir('/demo/acme-models')).toContain('schemas');
  });
});

describe('miniRender', () => {
  it('handles for loops, filters and partials', () => {
    const out = miniRender('t', "{% render 'h' %}{% for p in props %}{{ p | pascal_case }},{% endfor %}", { props: ['a b', 'c_d'] }, { h: 'H\n' });
    expect(out).toBe('H\nAB,CD,');
  });
  it('throws positioned errors for unknown partials and unterminated tags', () => {
    expect(() => miniRender('t', "x\n{% render 'zz' %}", {}, {})).toThrow(MiniRenderError);
    try {
      miniRender('t', 'a {{ b', {}, {});
    } catch (e) {
      expect((e as MiniRenderError).line).toBe(1);
    }
  });
  it('case helpers', () => {
    expect(applyCase('userId', 'snake')).toBe('user_id');
    expect(applyCase('user id', 'pascal')).toBe('UserId');
    expect(applyCase('OrderItem', 'kebab')).toBe('order-item');
  });
});
