import path from 'node:path';
import {
  TemplateSetError,
  createProjectConfig,
  formatDiagnostic,
  type StructogenEngine,
} from '@xpleria/structogen-core';
import {
  IPC_CHANNELS as C,
  type AppInfo,
  type EjectResult,
  type GenerateRequest,
  type OpenDialogOptions,
  type ProjectConfig,
  type ProjectInfo,
  type SaveDialogOptions,
} from '@xpleria/structogen-common';
import { normalizePlatform } from '@xpleria/structogen-utils';
import type { HandlerFileSystem } from './node-file-system';

export interface HandlerDialogs {
  open(options: OpenDialogOptions): Promise<string[] | null>;
  save(options: SaveDialogOptions): Promise<string | null>;
}

export interface HandlerDeps {
  /** Builds an engine for a project (or none). Results are cached per project file by the handlers. */
  engineFactory: (projectFile?: string) => Promise<StructogenEngine>;
  fs: HandlerFileSystem;
  dialogs: HandlerDialogs;
  /** Informational user-level locations (already baked into engineFactory). */
  paths: { userPluginDir: string; userTemplateDir: string };
  appVersion: string;
  /** Defaults to the current process platform. */
  platform?: NodeJS.Platform;
}

export type IpcHandler = (...args: any[]) => Promise<unknown>;
export type HandlerMap = Record<string, IpcHandler>;

const EXAMPLE_SCHEMA = {
  title: 'Example',
  type: 'object',
  properties: {
    name: { type: 'string' },
    status: { type: 'string', enum: ['active', 'inactive'] },
    tags: { type: 'array', items: { type: 'string' } },
  },
  required: ['name'],
};

function str(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${what} must be a non-empty string`);
  return value;
}

/** Rejects '..' segments, absolute paths and NULs in a relative name (template or set). */
function safeRelativeName(value: unknown, what: string): string {
  const name = str(value, what);
  if (name.includes('\0')) throw new Error(`Invalid ${what} '${name}'`);
  if (path.isAbsolute(name) || path.win32.isAbsolute(name) || path.posix.isAbsolute(name) || /^[A-Za-z]:/.test(name)) {
    throw new Error(`Invalid ${what} '${name}': absolute paths are not allowed`);
  }
  if (name.split(/[\\/]+/).some((seg) => seg === '..')) {
    throw new Error(`Invalid ${what} '${name}': '..' is not allowed`);
  }
  return name;
}

const same = (a: string, b: string): boolean => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

export function createHandlers(deps: HandlerDeps): HandlerMap {
  const { fs, dialogs } = deps;
  const engines = new Map<string, Promise<StructogenEngine>>();
  const key = (projectFile?: string): string => (projectFile ? path.resolve(projectFile) : '');

  const engineFor = (projectFile?: string): Promise<StructogenEngine> => {
    const k = key(projectFile);
    let engine = engines.get(k);
    if (!engine) {
      engine = deps.engineFactory(projectFile);
      engines.set(k, engine);
      // Do not cache failures (e.g. project file not there yet).
      engine.catch(() => engines.delete(k));
    }
    return engine;
  };
  const invalidate = (projectFile: string): void => void engines.delete(key(projectFile));

  const optionalFile = (v: unknown): string | undefined => (v === undefined || v === null || v === '' ? undefined : str(v, 'projectFile'));

  async function projectInfo(projectFile: string): Promise<ProjectInfo> {
    return (await engineFor(projectFile)).getProjectInfo(projectFile);
  }

  async function firstTemplateDir(projectFile: string): Promise<string> {
    const info = await projectInfo(projectFile);
    const dir = info.templateDirs[0];
    if (!dir) throw new Error(`Project ${projectFile} has no template directory`);
    return dir;
  }

  const handlers: HandlerMap = {
    [C.appInfo]: async (): Promise<AppInfo> => ({
      version: deps.appVersion,
      platform: normalizePlatform(deps.platform ?? process.platform),
    }),

    [C.dialogOpen]: async (options?: OpenDialogOptions) => dialogs.open(options ?? {}),
    [C.dialogSave]: async (options?: SaveDialogOptions) => dialogs.save(options ?? {}),

    [C.readFile]: async (p: unknown) => fs.readFile(str(p, 'filePath')),
    [C.writeFile]: async (p: unknown, content: unknown) => {
      if (typeof content !== 'string') throw new Error('content must be a string');
      await fs.writeFile(str(p, 'filePath'), content);
    },
    [C.pathExists]: async (p: unknown) => fs.pathExists(str(p, 'filePath')),
    [C.readDir]: async (p: unknown) => fs.readDir(str(p, 'dirPath')),
    [C.isDirectory]: async (p: unknown) => fs.isDirectory(str(p, 'dirPath')),

    [C.createProject]: async (projectDir: unknown, targets: unknown): Promise<ProjectInfo> => {
      const dir = path.resolve(str(projectDir, 'projectDir'));
      const file = path.join(dir, 'structogen.json');
      if (await fs.pathExists(file)) throw new Error(`${file} already exists; refusing to overwrite it.`);
      const names = (Array.isArray(targets) ? targets : []).filter((t): t is string => typeof t === 'string' && t.trim() !== '').map((t) => t.trim());
      if (names.length === 0) throw new Error('At least one target is required.');
      const schemas = path.join(dir, 'schemas');
      const hasSchema = (await fs.isDirectory(schemas)) && (await fs.readDir(schemas)).some((n) => n.toLowerCase().endsWith('.json'));
      if (!hasSchema) {
        await fs.writeFile(path.join(schemas, 'example.schema.json'), JSON.stringify(EXAMPLE_SCHEMA, null, 2) + '\n');
      }
      await fs.writeFile(file, JSON.stringify(createProjectConfig(names), null, 2) + '\n');
      invalidate(file);
      return projectInfo(file);
    },

    [C.loadProject]: async (projectFile: unknown) => projectInfo(str(projectFile, 'projectFile')),

    [C.saveProject]: async (projectFile: unknown, config: ProjectConfig): Promise<ProjectInfo> => {
      const file = str(projectFile, 'projectFile');
      if (config === null || typeof config !== 'object') throw new Error('config must be an object');
      await fs.writeFile(file, JSON.stringify(config, null, 2) + '\n');
      invalidate(file);
      return projectInfo(file);
    },

    [C.preview]: async (request: GenerateRequest) => (await engineFor(request?.projectFile)).preview(request),
    [C.generate]: async (request: GenerateRequest) => (await engineFor(request?.projectFile)).generate(request),
    [C.validate]: async (request: GenerateRequest) => (await engineFor(request?.projectFile)).validate(request),

    [C.listTemplateSets]: async (projectFile?: unknown) => {
      const file = optionalFile(projectFile);
      return (await engineFor(file)).listTemplateSets(file);
    },
    [C.getTemplateSet]: async (name: unknown, projectFile?: unknown) => {
      const file = optionalFile(projectFile);
      return (await engineFor(file)).getTemplateSet(str(name, 'name'), file);
    },
    [C.listPlugins]: async (projectFile?: unknown) => (await engineFor(optionalFile(projectFile))).listPlugins(),

    [C.saveProjectTemplate]: async (projectFile: unknown, set: unknown, template: unknown, content: unknown) => {
      const file = str(projectFile, 'projectFile');
      const setName = safeRelativeName(set, 'template set name');
      const templateName = safeRelativeName(template, 'template name');
      if (typeof content !== 'string') throw new Error('content must be a string');
      const dir = await firstTemplateDir(file);
      await fs.writeFile(path.join(dir, setName, `${templateName}.liquid`), content);
      invalidate(file);
    },

    [C.revertProjectTemplate]: async (projectFile: unknown, set: unknown, template: unknown) => {
      const file = str(projectFile, 'projectFile');
      const setName = safeRelativeName(set, 'template set name');
      const templateName = safeRelativeName(template, 'template name');
      const dir = await firstTemplateDir(file);
      const target = path.join(dir, setName, `${templateName}.liquid`);
      await fs.removeFile(target);
      // Prune now-empty folders, never the templates dir itself.
      let current = path.dirname(target);
      while (!same(current, dir) && path.resolve(current).length > path.resolve(dir).length) {
        if (!(await fs.removeDirIfEmpty(current))) break;
        current = path.dirname(current);
      }
      invalidate(file);
    },

    [C.ejectTemplates]: async (projectFile: unknown, set: unknown, templates?: string[], force?: boolean): Promise<EjectResult> => {
      const file = str(projectFile, 'projectFile');
      const setName = str(set, 'template set name');
      const files = Array.isArray(templates) && templates.length > 0 ? templates.map((t) => safeRelativeName(t, 'template name')) : undefined;
      const dir = await firstTemplateDir(file);
      try {
        const result = await (await engineFor(file)).ejectTemplates(setName, dir, files, force === true, file);
        return { written: result.written, skipped: result.skipped };
      } catch (e) {
        if (e instanceof TemplateSetError) {
          throw new Error(`Cannot eject template set '${setName}': ${e.diagnostics.map(formatDiagnostic).join('; ')}`);
        }
        throw e;
      } finally {
        invalidate(file);
      }
    },
  };
  return handlers;
}
