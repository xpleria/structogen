import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { IPC_CHANNELS as C, type ProjectConfig } from '@xpleria/structogen-common';
import typescript from '@xpleria/structogen-generator-typescript';
import python from '@xpleria/structogen-generator-python';

import { builtinTemplateLocator, createEngineFactory, relocateBuiltins } from './engine-factory';
import { createHandlers, type HandlerMap } from './ipc-handlers';
import { NodeFileSystem } from './node-file-system';

const generatorsDir = path.resolve(__dirname, '..', '..', 'generators');

let tmp: string;
let handlers: HandlerMap;
let dialogs: { open: Mock<(o: unknown) => Promise<string[] | null>>; save: Mock<(o: unknown) => Promise<string | null>> };
let factoryCalls: Array<string | undefined>;

const call = (channel: string, ...args: unknown[]): Promise<any> => handlers[channel](...args);
const exists = (p: string): Promise<boolean> => fsp.access(p).then(() => true, () => false);

beforeEach(async () => {
  tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'sg-desktop-'));
  const nodeFs = new NodeFileSystem();
  const builtins = relocateBuiltins(
    [typescript, python],
    builtinTemplateLocator({ packaged: false, resourcesPath: '', generatorsDir }),
  );
  const paths = { userPluginDir: path.join(tmp, 'home', 'plugins'), userTemplateDir: path.join(tmp, 'home', 'templates') };
  const factory = createEngineFactory({ fs: nodeFs, builtins, ...paths, version: '9.9.9', baseDir: tmp, warn: () => undefined });
  factoryCalls = [];
  dialogs = { open: vi.fn(async () => ['/x']), save: vi.fn(async () => null) };
  handlers = createHandlers({
    engineFactory: (f) => {
      factoryCalls.push(f);
      return factory(f);
    },
    fs: nodeFs,
    dialogs,
    paths,
    appVersion: '9.9.9',
    platform: 'win32',
  });
});

afterEach(async () => {
  await fsp.rm(tmp, { recursive: true, force: true });
});

async function newProject(): Promise<{ dir: string; file: string }> {
  const dir = path.join(tmp, 'proj');
  const info = await call(C.createProject, dir, ['typescript']);
  return { dir, file: info.projectFile };
}

describe('every IPC channel has a handler', () => {
  it('covers all invoke channels', () => {
    const invoke = Object.entries(C)
      .filter(([k]) => !k.startsWith('window'))
      .map(([, v]) => v)
      .sort();
    expect(Object.keys(handlers).sort()).toEqual(invoke);
  });
});

describe('app, dialogs and files', () => {
  it('returns app info', async () => {
    expect(await call(C.appInfo)).toEqual({ version: '9.9.9', platform: 'windows' });
  });

  it('delegates dialogs', async () => {
    expect(await call(C.dialogOpen, { title: 't' })).toEqual(['/x']);
    expect(dialogs.open).toHaveBeenCalledWith({ title: 't' });
    expect(await call(C.dialogSave, {})).toBeNull();
  });

  it('reads, writes, lists and checks paths', async () => {
    const f = path.join(tmp, 'a', 'b.txt');
    await call(C.writeFile, f, 'hello');
    expect(await call(C.readFile, f)).toBe('hello');
    expect(await call(C.pathExists, f)).toBe(true);
    expect(await call(C.pathExists, f + '.no')).toBe(false);
    expect(await call(C.readDir, path.dirname(f))).toEqual(['b.txt']);
    expect(await call(C.isDirectory, path.dirname(f))).toBe(true);
    expect(await call(C.isDirectory, f)).toBe(false);
  });

  it('rejects bad arguments and missing files', async () => {
    await expect(call(C.readFile, path.join(tmp, 'nope'))).rejects.toBeInstanceOf(Error);
    await expect(call(C.readFile, '')).rejects.toThrow(/filePath/);
    await expect(call(C.writeFile, path.join(tmp, 'x'), 5)).rejects.toThrow(/content/);
  });
});

describe('projects', () => {
  it('createProject writes structogen.json and an example schema', async () => {
    const dir = path.join(tmp, 'p1');
    const info = await call(C.createProject, dir, ['typescript', 'python']);
    expect(path.resolve(info.projectFile)).toBe(path.join(dir, 'structogen.json'));
    expect(info.targets.map((t: { name: string }) => t.name)).toEqual(['typescript', 'python']);
    expect(info.schemaFiles).toHaveLength(1);
    expect(info.schemaFiles[0]).toMatch(/example\.schema\.json$/);
    const raw = await fsp.readFile(path.join(dir, 'structogen.json'), 'utf8');
    expect(raw.endsWith('\n')).toBe(true);
    expect(JSON.parse(raw).targets).toBeDefined();
    expect(await exists(path.join(dir, 'schemas', 'example.schema.json'))).toBe(true);
  });

  it('createProject keeps existing schemas', async () => {
    const dir = path.join(tmp, 'p2');
    await fsp.mkdir(path.join(dir, 'schemas'), { recursive: true });
    await fsp.writeFile(path.join(dir, 'schemas', 'mine.json'), JSON.stringify({ title: 'Mine', type: 'object', properties: {} }));
    await call(C.createProject, dir, ['typescript']);
    expect(await exists(path.join(dir, 'schemas', 'example.schema.json'))).toBe(false);
  });

  it('createProject refuses to overwrite and validates targets', async () => {
    const { dir } = await newProject();
    const before = await fsp.readFile(path.join(dir, 'structogen.json'), 'utf8');
    await expect(call(C.createProject, dir, ['python'])).rejects.toThrow(/already exists/);
    expect(await fsp.readFile(path.join(dir, 'structogen.json'), 'utf8')).toBe(before);
    await expect(call(C.createProject, path.join(tmp, 'p3'), [])).rejects.toThrow(/target/i);
    await expect(call(C.createProject, path.join(tmp, 'p3'), ['  '])).rejects.toThrow(/target/i);
  });

  it('loadProject returns ProjectInfo; a missing project file yields an SG4002 diagnostic', async () => {
    const { file, dir } = await newProject();
    const info = await call(C.loadProject, file);
    expect(path.resolve(info.projectDir)).toBe(dir);
    expect(info.templateDirs[0]).toMatch(/templates$/);
    await expect(call(C.loadProject, path.join(tmp, 'ghost', 'structogen.json'))).resolves.toMatchObject({
      diagnostics: [{ code: 'SG4002', severity: 'error' }],
    });
  });

  it('saveProject writes pretty JSON with trailing newline and returns fresh info', async () => {
    const { file } = await newProject();
    const config = JSON.parse(await fsp.readFile(file, 'utf8')) as ProjectConfig;
    config.targets['python'] = { templateSet: 'python' };
    const info = await call(C.saveProject, file, config);
    expect(info.targets.map((t: { name: string }) => t.name)).toContain('python');
    const raw = await fsp.readFile(file, 'utf8');
    expect(raw).toBe(JSON.stringify(config, null, 2) + '\n');
    await expect(call(C.saveProject, file, null)).rejects.toThrow(/config/);
  });
});

describe('engine operations', () => {
  it('validate, preview and generate pass through', async () => {
    const { dir, file } = await newProject();
    expect(await call(C.validate, { projectFile: file })).toEqual([]);
    const preview = await call(C.preview, { projectFile: file });
    expect(preview.success).toBe(true);
    expect(preview.files.length).toBeGreaterThan(0);
    expect(await exists(path.join(dir, 'generated'))).toBe(false);
    const gen = await call(C.generate, { projectFile: file });
    expect(gen.success).toBe(true);
    expect(await exists(path.join(dir, 'generated'))).toBe(true);
  });

  it('reports unknown targets as diagnostics rather than throwing', async () => {
    const { file } = await newProject();
    const result = await call(C.preview, { projectFile: file, targets: ['nope'] });
    expect(result.success).toBe(false);
    expect(result.errors.join('\n')).toMatch(/nope/);
  });

  it('caches engines per project file and invalidates on save', async () => {
    const { file } = await newProject();
    factoryCalls.length = 0; // createProject already cached the engine for this file
    await call(C.validate, { projectFile: file });
    await call(C.validate, { projectFile: file });
    expect(factoryCalls).toHaveLength(0);
    await call(C.saveProjectTemplate, file, 'typescript', 'interface', 'x');
    await call(C.validate, { projectFile: file });
    await call(C.validate, { projectFile: file });
    expect(factoryCalls).toEqual([file]);
    const config = JSON.parse(await fsp.readFile(file, 'utf8')) as ProjectConfig;
    await call(C.saveProject, file, config);
    await call(C.revertProjectTemplate, file, 'typescript', 'interface');
    await call(C.ejectTemplates, file, 'python', ['interface']).catch(() => undefined);
    expect(factoryCalls.length).toBeGreaterThanOrEqual(2);
  });
});

describe('templates and plugins', () => {
  it('lists built-in sets without a project', async () => {
    const sets = await call(C.listTemplateSets);
    expect(sets.map((s: { name: string }) => s.name).sort()).toEqual(['python', 'typescript']);
    expect(sets.find((s: { name: string }) => s.name === 'typescript')).toMatchObject({ displayName: 'TypeScript', layers: ['plugin'] });
  });

  it('getTemplateSet returns templates and origins', async () => {
    const set = await call(C.getTemplateSet, 'typescript');
    expect(Object.keys(set.templates)).toContain('interface');
    expect(set.origins['interface']).toBe('plugin');
    const missing = await call(C.getTemplateSet, 'does-not-exist');
    expect(missing.templates).toEqual({});
    expect(missing.diagnostics.length).toBeGreaterThan(0);
  });

  it('lists plugins', async () => {
    const plugins = await call(C.listPlugins);
    expect(plugins).toEqual([
      { name: '@xpleria/structogen-generator-typescript', origin: 'builtin', templateSets: ['typescript'] },
      { name: '@xpleria/structogen-generator-python', origin: 'builtin', templateSets: ['python'] },
    ]);
    const { file } = await newProject();
    expect((await call(C.listPlugins, file)).length).toBe(2);
  });

  it('saveProjectTemplate writes into the first template dir and shows as project layer', async () => {
    const { dir, file } = await newProject();
    await call(C.saveProjectTemplate, file, 'typescript', 'interface', 'custom {{ type.name }}');
    const written = path.join(dir, 'templates', 'typescript', 'interface.liquid');
    expect(await fsp.readFile(written, 'utf8')).toBe('custom {{ type.name }}');
    const set = await call(C.getTemplateSet, 'typescript', file);
    expect(set.origins['interface']).toBe('project');
    expect(set.templates['interface']).toBe('custom {{ type.name }}');
    const sets = await call(C.listTemplateSets, file);
    expect(sets.find((s: { name: string }) => s.name === 'typescript').layers[0]).toBe('project');
  });

  it('saveProjectTemplate rejects unsafe names', async () => {
    const { dir, file } = await newProject();
    for (const bad of ['../evil', 'a/../../evil', '/abs', 'C:\\abs', '..']) {
      await expect(call(C.saveProjectTemplate, file, 'typescript', bad, 'x')).rejects.toThrow(/Invalid template name/);
    }
    await expect(call(C.saveProjectTemplate, file, '../set', 'interface', 'x')).rejects.toThrow(/Invalid template set name/);
    await expect(call(C.saveProjectTemplate, file, 'typescript', 'interface', 5)).rejects.toThrow(/content/);
    expect(await exists(path.join(dir, 'templates'))).toBe(false);
    expect(await exists(path.join(tmp, 'evil.liquid'))).toBe(false);
  });

  it('revertProjectTemplate deletes the file, prunes empty folders, keeps templates dir', async () => {
    const { dir, file } = await newProject();
    await call(C.saveProjectTemplate, file, 'typescript', 'partials/p', 'x');
    await call(C.saveProjectTemplate, file, 'typescript', 'interface', 'y');
    await call(C.revertProjectTemplate, file, 'typescript', 'partials/p');
    expect(await exists(path.join(dir, 'templates', 'typescript', 'partials'))).toBe(false);
    expect(await exists(path.join(dir, 'templates', 'typescript', 'interface.liquid'))).toBe(true);
    await call(C.revertProjectTemplate, file, 'typescript', 'interface');
    expect(await exists(path.join(dir, 'templates', 'typescript'))).toBe(false);
    expect(await exists(path.join(dir, 'templates'))).toBe(true);
    const set = await call(C.getTemplateSet, 'typescript', file);
    expect(set.origins['interface']).toBe('plugin');
  });

  it('revertProjectTemplate on an absent file is a no-op; bad names still rejected', async () => {
    const { file } = await newProject();
    await expect(call(C.revertProjectTemplate, file, 'typescript', 'interface')).resolves.toBeUndefined();
    await expect(call(C.revertProjectTemplate, file, 'typescript', '../x')).rejects.toThrow(/Invalid template name/);
  });

  it('ejectTemplates writes into the first template dir, skips existing unless forced', async () => {
    const { dir, file } = await newProject();
    const first = await call(C.ejectTemplates, file, 'typescript', ['interface']);
    expect(first.written).toHaveLength(1);
    expect(first.skipped).toEqual([]);
    expect(await exists(path.join(dir, 'templates', 'typescript', 'interface.liquid'))).toBe(true);
    const second = await call(C.ejectTemplates, file, 'typescript', ['interface']);
    expect(second.written).toEqual([]);
    expect(second.skipped).toHaveLength(1);
    const forced = await call(C.ejectTemplates, file, 'typescript', ['interface'], true);
    expect(forced.written).toHaveLength(1);
    const all = await call(C.ejectTemplates, file, 'python');
    expect(all.written.length).toBeGreaterThan(1);
  });

  it('ejectTemplates turns TemplateSetError into an Error listing the diagnostics', async () => {
    const { file } = await newProject();
    const err = await call(C.ejectTemplates, file, 'no-such-set').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/Cannot eject template set 'no-such-set'/);
    expect((err as Error).message).toMatch(/no-such-set/);
    const err2 = await call(C.ejectTemplates, file, 'typescript', ['nope']).catch((e: unknown) => e);
    expect(err2).toBeInstanceOf(Error);
    expect((err2 as Error).message).toMatch(/nope/);
  });
});

describe('built-in locator', () => {
  it('maps packaged and dev locations', () => {
    const packaged = builtinTemplateLocator({ packaged: true, resourcesPath: '/res', generatorsDir: '/gen' });
    expect(packaged('@xpleria/structogen-generator-cpp', 'cpp')).toBe(path.join('/res', 'templates', 'cpp'));
    const dev = builtinTemplateLocator({ packaged: false, resourcesPath: '/res', generatorsDir: '/gen' });
    expect(dev('@xpleria/structogen-generator-cpp', 'cpp')).toBe(path.join('/gen', 'structogen-generator-cpp', 'templates', 'cpp'));
  });
});
