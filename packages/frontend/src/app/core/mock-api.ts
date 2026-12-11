import type {
  Diagnostic,
  GenerateRequest,
  GenerateResult,
  GeneratedFile,
  ProjectConfig,
} from '@xpleria/structogen-common';
import type {
  AppInfo,
  EjectResult,
  OpenDialogOptions,
  PluginSummary,
  ProjectInfo,
  SaveDialogOptions,
  StructogenApi,
  TemplateLayerKind,
  TemplateSetDetails,
  TemplateSetSummary,
} from '@xpleria/structogen-common';
import {
  DEMO_DIR,
  DEMO_HEADER_TEXT,
  DEMO_ORDER_SCHEMA,
  DEMO_PROJECT_FILE,
  DEMO_USER_LAYER,
  DEMO_USER_SCHEMA,
  EXAMPLE_SCHEMA,
  SET_DEFS,
  type CaseStyle,
  type SetDef,
} from './mock-data';
import { baseName, dirName, joinPath, normalizePath } from './util';

// ---------------------------------------------------------------- helpers

export function splitWords(s: string): string[] {
  return s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

export function applyCase(s: string, style: CaseStyle | 'constant'): string {
  const w = splitWords(s).map((x) => x.toLowerCase());
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  switch (style) {
    case 'pascal':
      return w.map(cap).join('');
    case 'camel':
      return w.map((x, i) => (i === 0 ? x : cap(x))).join('');
    case 'snake':
      return w.join('_');
    case 'kebab':
      return w.join('-');
    case 'constant':
      return w.join('_').toUpperCase();
  }
}

const FILTERS: Record<string, (v: unknown) => unknown> = {
  pascal_case: (v) => applyCase(String(v ?? ''), 'pascal'),
  camel_case: (v) => applyCase(String(v ?? ''), 'camel'),
  snake_case: (v) => applyCase(String(v ?? ''), 'snake'),
  kebab_case: (v) => applyCase(String(v ?? ''), 'kebab'),
  constant_case: (v) => applyCase(String(v ?? ''), 'constant'),
  upcase: (v) => String(v ?? '').toUpperCase(),
  downcase: (v) => String(v ?? '').toLowerCase(),
  quote: (v) => JSON.stringify(v),
  json: (v) => JSON.stringify(v),
};

function lookup(ctx: Record<string, unknown>, path: string): unknown {
  let cur: unknown = ctx;
  for (const seg of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

export class MiniRenderError extends Error {
  constructor(
    message: string,
    readonly template: string,
    readonly line: number,
    readonly column: number,
  ) {
    super(message);
  }
}

function lineCol(src: string, index: number): { line: number; column: number } {
  const before = src.slice(0, index).split('\n');
  return { line: before.length, column: before[before.length - 1]!.length + 1 };
}

/**
 * A deliberately tiny Liquid subset (variables + filters, one level of
 * `for`, `render`/`include`) so the mock preview reacts to template edits.
 */
export function miniRender(
  name: string,
  src: string,
  ctx: Record<string, unknown>,
  templates: Record<string, string>,
  depth = 0,
): string {
  if (depth > 8) throw new MiniRenderError('Partial recursion too deep', name, 1, 1);
  let out = src.replace(
    /\{%-?\s*for\s+(\w+)\s+in\s+([\w.]+)\s*-?%\}([\s\S]*?)\{%-?\s*endfor\s*-?%\}/g,
    (_m, v: string, coll: string, body: string) => {
      const list = lookup(ctx, coll);
      if (!Array.isArray(list)) return '';
      return list.map((item) => miniRender(name, body, { ...ctx, [v]: item }, templates, depth + 1)).join('');
    },
  );
  out = out.replace(/\{%-?\s*(?:render|include)\s+'([^']+)'\s*-?%\}/g, (m, partial: string, offset: number) => {
    const p = templates[partial];
    if (p === undefined) {
      const { line, column } = lineCol(src, offset);
      throw new MiniRenderError(`Template '${partial}' not found`, name, line, column);
    }
    return miniRender(partial, p, ctx, templates, depth + 1);
  });
  out = out.replace(/\{\{\s*([^}]*?)\s*\}\}/g, (_m, expr: string, offset: number) => {
    const [path, ...filters] = expr.split('|').map((x) => x.trim());
    let value: unknown = lookup(ctx, path!);
    for (const f of filters) {
      const fn = FILTERS[f!.split(':')[0]!.trim()];
      if (!fn) {
        const { line, column } = lineCol(src, offset);
        throw new MiniRenderError(`undefined filter: ${f}`, name, line, column);
      }
      value = fn(value);
    }
    return value === undefined || value === null ? '' : String(value);
  });
  const stray = /\{\{|\{%/.exec(out);
  if (stray && depth === 0) {
    const { line, column } = lineCol(src, src.indexOf(stray[0]));
    throw new MiniRenderError('Unterminated tag', name, line, column);
  }
  return out;
}

// ------------------------------------------------------------ schema model

type RefLite =
  | { kind: 'primitive'; name: string; format?: string }
  | { kind: 'named'; name: string }
  | { kind: 'array'; items: RefLite };

interface LiteType {
  name: string;
  kind: 'object' | 'enum';
  description?: string;
  properties: Array<{ name: string; type: RefLite; required: boolean; description?: string }>;
  values: string[];
  source: string;
}

type SchemaNode = Record<string, unknown>;

function refOf(node: SchemaNode, owner: string, propName: string, out: LiteType[], source: string): RefLite {
  if (typeof node['$ref'] === 'string') return { kind: 'named', name: baseName(node['$ref']) };
  if (Array.isArray(node['enum'])) {
    const name = owner + applyCase(propName, 'pascal');
    out.push({ name, kind: 'enum', properties: [], values: node['enum'].map(String), source });
    return { kind: 'named', name };
  }
  if (node['type'] === 'array' && node['items'] && typeof node['items'] === 'object') {
    return { kind: 'array', items: refOf(node['items'] as SchemaNode, owner, propName + 'Item', out, source) };
  }
  const t = typeof node['type'] === 'string' ? node['type'] : 'any';
  const format = typeof node['format'] === 'string' ? node['format'] : undefined;
  return { kind: 'primitive', name: ['string', 'integer', 'number', 'boolean'].includes(t) ? t : 'any', format };
}

function objectType(name: string, node: SchemaNode, out: LiteType[], source: string): LiteType {
  const required = new Set<string>(Array.isArray(node['required']) ? (node['required'] as string[]) : []);
  const props = (node['properties'] ?? {}) as Record<string, SchemaNode>;
  const type: LiteType = {
    name,
    kind: 'object',
    description: typeof node['description'] === 'string' ? node['description'] : undefined,
    properties: [],
    values: [],
    source,
  };
  for (const [pname, pnode] of Object.entries(props)) {
    type.properties.push({
      name: pname,
      type: refOf(pnode, name, pname, out, source),
      required: required.has(pname),
      description: typeof pnode['description'] === 'string' ? pnode['description'] : undefined,
    });
  }
  return type;
}

export function parseSchemaTypes(source: string, doc: SchemaNode): LiteType[] {
  const out: LiteType[] = [];
  const rootName = typeof doc['title'] === 'string' ? applyCase(doc['title'], 'pascal') : applyCase(baseName(source).replace(/\.json$/, ''), 'pascal');
  const root = objectType(rootName, doc, out, source);
  const defs = (doc['$defs'] ?? {}) as Record<string, SchemaNode>;
  const defTypes = Object.entries(defs).map(([k, v]) => objectType(k, v, out, source));
  return [root, ...defTypes, ...out];
}

function globToRegex(glob: string): RegExp {
  const re = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '(?:.*/)?');
  return new RegExp(`^${re}$`);
}

// --------------------------------------------------------------- the mock

export interface MockOptions {
  /** Artificial latency per call (ms). 0 in tests. */
  latencyMs?: number;
}

export class MockStructogenApi implements StructogenApi {
  /** In-memory file system: absolute path -> content. */
  readonly fs = new Map<string, string>();
  /** Project layer: `${projectFile}|${set}|${template}` -> content. */
  private readonly overrides = new Map<string, string>();
  private readonly userLayer = new Map<string, string>();
  private readonly latency: number;
  private newProjects = 0;

  constructor(opts: MockOptions = {}) {
    this.latency = opts.latencyMs ?? 0;
    this.fs.set(`${DEMO_DIR}/schemas/user.json`, JSON.stringify(DEMO_USER_SCHEMA, null, 2) + '\n');
    this.fs.set(`${DEMO_DIR}/schemas/order.json`, JSON.stringify(DEMO_ORDER_SCHEMA, null, 2) + '\n');
    const config: ProjectConfig = {
      schemas: ['schemas/**/*.json'],
      outputDir: 'generated',
      templateDirs: ['templates'],
      header: DEMO_HEADER_TEXT,
      targets: {
        csharp: { options: { namespace: 'Acme.Models' } },
        typescript: { outputDir: 'web/src/models' },
        python: {},
      },
    };
    this.fs.set(DEMO_PROJECT_FILE, JSON.stringify(config, null, 2) + '\n');
    for (const [set, files] of Object.entries(DEMO_USER_LAYER)) {
      for (const [name, content] of Object.entries(files)) this.userLayer.set(`${set}|${name}`, content);
    }
  }

  private async tick(): Promise<void> {
    if (this.latency > 0) await new Promise((r) => setTimeout(r, this.latency));
  }

  // -- generic / app
  async invoke(channel: string): Promise<unknown> {
    await this.tick();
    throw new Error(`Mock bridge: unknown channel '${channel}'`);
  }
  send(): void {
    /* no-op */
  }
  async getAppInfo(): Promise<AppInfo> {
    return { version: '0.1.0-mock', platform: 'windows' };
  }

  // -- dialogs
  async showOpenDialog(options: OpenDialogOptions): Promise<string[] | null> {
    await this.tick();
    if (options.properties?.includes('openDirectory')) return [`/demo/new-project-${++this.newProjects}`];
    return [DEMO_PROJECT_FILE];
  }
  async showSaveDialog(_options: SaveDialogOptions): Promise<string | null> {
    return `/demo/export.json`;
  }

  // -- files
  async readFile(filePath: string): Promise<string> {
    await this.tick();
    const c = this.fs.get(normalizePath(filePath));
    if (c === undefined) throw new Error(`ENOENT: no such file '${filePath}'`);
    return c;
  }
  async writeFile(filePath: string, content: string): Promise<void> {
    await this.tick();
    this.fs.set(normalizePath(filePath), content);
  }
  async pathExists(filePath: string): Promise<boolean> {
    const p = normalizePath(filePath).replace(/\/$/, '');
    return this.fs.has(p) || [...this.fs.keys()].some((k) => k.startsWith(p + '/'));
  }
  async readDir(dirPath: string): Promise<string[]> {
    const p = normalizePath(dirPath).replace(/\/$/, '') + '/';
    const names = new Set<string>();
    for (const k of this.fs.keys()) if (k.startsWith(p)) names.add(k.slice(p.length).split('/')[0]!);
    return [...names].sort();
  }

  // -- projects
  private buildInfo(projectFile: string): ProjectInfo {
    const text = this.fs.get(projectFile);
    if (text === undefined) throw new Error(`Project file not found: ${projectFile}`);
    const config = JSON.parse(text) as ProjectConfig;
    const projectDir = dirName(projectFile);
    const matchers = config.schemas.map((g) => globToRegex(normalizePath(g)));
    const excluders = (config.exclude ?? []).map((g) => globToRegex(normalizePath(g)));
    const schemaFiles = [...this.fs.keys()]
      .filter((k) => k.startsWith(projectDir + '/'))
      .map((k) => ({ abs: k, rel: k.slice(projectDir.length + 1) }))
      .filter(({ rel }) => matchers.some((m) => m.test(rel)) && !excluders.some((m) => m.test(rel)))
      .map(({ abs }) => abs)
      .sort();
    const targets = Object.entries(config.targets).map(([name, t]) => ({
      name,
      templateSet: t.templateSet ?? name,
      outputDir: joinPath(projectDir, t.outputDir ?? `${config.outputDir ?? 'generated'}/${name}`),
      options: t.options ?? {},
    }));
    return {
      projectFile,
      projectDir,
      config,
      schemaFiles,
      targets,
      templateDirs: (config.templateDirs ?? ['templates']).map((d) => joinPath(projectDir, d)),
      diagnostics: [],
    };
  }

  async createProject(projectDir: string, targets: string[]): Promise<ProjectInfo> {
    await this.tick();
    const dir = normalizePath(projectDir).replace(/\/$/, '');
    const file = `${dir}/structogen.json`;
    const config: ProjectConfig = {
      schemas: ['schemas/**/*.json'],
      outputDir: 'generated',
      targets: Object.fromEntries(targets.map((t) => [t, {}])),
    };
    this.fs.set(file, JSON.stringify(config, null, 2) + '\n');
    const hasSchema = [...this.fs.keys()].some((k) => k.startsWith(`${dir}/schemas/`));
    if (!hasSchema) this.fs.set(`${dir}/schemas/example.json`, JSON.stringify(EXAMPLE_SCHEMA, null, 2) + '\n');
    return this.buildInfo(file);
  }
  async loadProject(projectFile: string): Promise<ProjectInfo> {
    await this.tick();
    return this.buildInfo(normalizePath(projectFile));
  }
  async saveProject(projectFile: string, config: ProjectConfig): Promise<ProjectInfo> {
    await this.tick();
    const file = normalizePath(projectFile);
    this.fs.set(file, JSON.stringify(config, null, 2) + '\n');
    return this.buildInfo(file);
  }

  // -- templates
  private def(name: string): SetDef | undefined {
    return SET_DEFS.find((s) => s.name === name);
  }

  private builtinTemplates(def: SetDef): Record<string, string> {
    return { header: def.header, class: def.classTemplate, enum: def.enumTemplate, ...(def.extraTemplates ?? {}) };
  }

  private builtinManifest(def: SetDef): Record<string, unknown> {
    return {
      name: def.name,
      displayName: def.displayName,
      extends: null,
      fileExtension: def.fileExtension,
      newline: 'lf',
      options: def.options,
      naming: { type: 'pascal', property: def.propertyCase, enumMember: def.propertyCase, file: def.fileCase },
      typeMap: def.typeMap,
      typeExpressions: { array: def.arrayFormat },
      outputs: [
        { template: 'class', for: 'object', path: `{{ type.names.file }}{{ set.fileExtension }}` },
        { template: 'enum', for: 'enum', path: `{{ type.names.file }}{{ set.fileExtension }}` },
      ],
    };
  }

  private overrideKey(projectFile: string | undefined, set: string, tpl: string): string {
    return `${projectFile ?? ''}|${set}|${tpl}`;
  }

  /** Effective templates + origins, highest layer first. */
  private resolveSet(name: string, projectFile?: string): { templates: Record<string, string>; origins: Record<string, TemplateLayerKind>; manifest: Record<string, unknown> } | undefined {
    const def = this.def(name);
    if (!def) return undefined;
    const templates: Record<string, string> = {};
    const origins: Record<string, TemplateLayerKind> = {};
    for (const [n, c] of Object.entries(this.builtinTemplates(def))) {
      templates[n] = c;
      origins[n] = 'plugin';
    }
    for (const [k, c] of this.userLayer) {
      const [s, n] = k.split('|');
      if (s === name && n) {
        templates[n] = c;
        origins[n] = 'user';
      }
    }
    let manifest = this.builtinManifest(def);
    origins['template-set.json'] = 'plugin';
    for (const [k, c] of this.overrides) {
      const [pf, s, n] = k.split('|');
      if (pf !== (projectFile ?? '') || s !== name || !n) continue;
      if (n === 'template-set.json') {
        manifest = { ...manifest, ...(JSON.parse(c) as Record<string, unknown>) };
        origins[n] = 'project';
      } else {
        templates[n] = c;
        origins[n] = 'project';
      }
    }
    return { templates, origins, manifest };
  }

  async listTemplateSets(projectFile?: string): Promise<TemplateSetSummary[]> {
    await this.tick();
    return SET_DEFS.map((def) => {
      const r = this.resolveSet(def.name, projectFile)!;
      const layers = new Set<TemplateLayerKind>(Object.values(r.origins));
      const order: TemplateLayerKind[] = ['project', 'user', 'plugin'];
      return { name: def.name, displayName: def.displayName, layers: order.filter((l) => layers.has(l)) };
    });
  }

  async getTemplateSet(name: string, projectFile?: string): Promise<TemplateSetDetails> {
    await this.tick();
    const r = this.resolveSet(name, projectFile);
    if (!r) throw new Error(`Template set '${name}' not found`);
    return { name, manifest: r.manifest, templates: r.templates, origins: r.origins, diagnostics: [] };
  }

  async saveProjectTemplate(projectFile: string, set: string, template: string, content: string): Promise<void> {
    await this.tick();
    if (!this.def(set)) throw new Error(`Template set '${set}' not found`);
    this.overrides.set(this.overrideKey(projectFile, set, template), content);
  }

  async revertProjectTemplate(projectFile: string, set: string, template: string): Promise<void> {
    await this.tick();
    this.overrides.delete(this.overrideKey(projectFile, set, template));
  }

  async ejectTemplates(projectFile: string, set: string, templates?: string[], force = false): Promise<EjectResult> {
    await this.tick();
    const r = this.resolveSet(set, undefined);
    if (!r) throw new Error(`Template set '${set}' not found`);
    const info = this.buildInfo(projectFile);
    const destDir = joinPath(info.templateDirs[0] ?? joinPath(info.projectDir, 'templates'), set);
    const names = templates ?? [...Object.keys(r.templates), 'template-set.json'];
    const written: string[] = [];
    const skipped: string[] = [];
    for (const n of names) {
      const key = this.overrideKey(projectFile, set, n);
      const file = n === 'template-set.json' ? `${destDir}/template-set.json` : `${destDir}/${n}.liquid`;
      if (this.overrides.has(key) && !force) {
        skipped.push(file);
        continue;
      }
      const content = n === 'template-set.json' ? JSON.stringify(r.manifest, null, 2) + '\n' : r.templates[n];
      if (content === undefined) {
        skipped.push(file);
        continue;
      }
      this.overrides.set(key, content);
      written.push(file);
    }
    return { written, skipped };
  }

  async listPlugins(): Promise<PluginSummary[]> {
    return SET_DEFS.map((d) => ({ name: `structogen-generator-${d.name}`, origin: 'builtin' as const, templateSets: [d.name] }));
  }

  // -- engine
  private loadTypes(info: ProjectInfo, schemaFiles: string[], diags: Diagnostic[]): LiteType[] {
    const types: LiteType[] = [];
    for (const file of schemaFiles) {
      const text = this.fs.get(file);
      if (text === undefined) {
        diags.push({ severity: 'error', code: 'SG1001', message: `Schema file not found`, source: file });
        continue;
      }
      try {
        types.push(...parseSchemaTypes(file, JSON.parse(text) as SchemaNode));
      } catch (e) {
        const m = /position (\d+)/.exec((e as Error).message);
        const pos = m ? lineCol(text, Number(m[1])) : { line: 1, column: 1 };
        diags.push({ severity: 'error', code: 'SG1001', message: `Invalid JSON: ${(e as Error).message}`, source: file, ...pos });
      }
    }
    void info;
    return types;
  }

  private schemaFilesFor(info: ProjectInfo, request: GenerateRequest): string[] {
    if (!request.schemas?.length) return info.schemaFiles;
    const matchers = request.schemas.map((g) => globToRegex(normalizePath(g)));
    return [...this.fs.keys()].filter((k) => matchers.some((m) => m.test(k) || m.test(k.slice(info.projectDir.length + 1))));
  }

  async validate(request: GenerateRequest): Promise<Diagnostic[]> {
    await this.tick();
    if (!request.projectFile) return [];
    const info = this.buildInfo(request.projectFile);
    const diags: Diagnostic[] = [];
    const types = this.loadTypes(info, this.schemaFilesFor(info, request), diags);
    const known = new Set(types.map((t) => t.name));
    for (const t of types) {
      for (const p of t.properties) {
        let ref = p.type;
        while (ref.kind === 'array') ref = ref.items;
        if (ref.kind === 'named' && !known.has(ref.name)) {
          diags.push({ severity: 'error', code: 'SG1002', message: `Unresolved $ref '${ref.name}'`, source: t.source, pointer: `/properties/${p.name}` });
        }
        if (!p.description && t.kind === 'object') {
          diags.push({ severity: 'warning', code: 'SG1050', message: `Property '${p.name}' of '${t.name}' has no description`, source: t.source, pointer: `/properties/${p.name}` });
        }
      }
    }
    return diags;
  }

  private run(request: GenerateRequest, write: boolean): GenerateResult {
    if (!request.projectFile) {
      return { success: false, outputFiles: [], diagnostics: [], errors: ['The mock bridge needs a projectFile'] };
    }
    const info = this.buildInfo(request.projectFile);
    const diagnostics: Diagnostic[] = [];
    const types = this.loadTypes(info, this.schemaFilesFor(info, request), diagnostics);
    const files: GeneratedFile[] = [];
    if (diagnostics.some((d) => d.severity === 'error')) {
      return { success: false, outputFiles: [], diagnostics, errors: diagnostics.map((d) => `${d.code}: ${d.message}`) };
    }
    const wanted = request.targets?.length ? request.targets : info.targets.map((t) => t.name);
    const outputDirOf = (name: string): string => {
      const cfg = info.config.targets[name];
      return (cfg?.outputDir ?? `${request.outputDir ?? info.config.outputDir ?? 'generated'}/${name}`).replace(/\/$/, '');
    };
    for (const targetName of wanted) {
      const target = info.targets.find((t) => t.name === targetName);
      if (!target) {
        diagnostics.push({ severity: 'error', code: 'SG2001', message: `Unknown target '${targetName}'` });
        continue;
      }
      const def = this.def(target.templateSet);
      const resolved = this.resolveSet(target.templateSet, request.projectFile);
      if (!def || !resolved) {
        diagnostics.push({ severity: 'error', code: 'SG3002', message: `Template set '${target.templateSet}' not found`, source: targetName });
        continue;
      }
      const options = { ...(resolved.manifest['options'] as Record<string, unknown>), ...target.options };
      const naming = (resolved.manifest['naming'] ?? {}) as Record<string, CaseStyle>;
      const typeMap = (resolved.manifest['typeMap'] ?? {}) as Record<string, string>;
      const arrayFmt = ((resolved.manifest['typeExpressions'] ?? {}) as Record<string, string>)['array'] ?? '{}[]';
      const ext = String(resolved.manifest['fileExtension'] ?? '');
      const typeExpr = (r: RefLite): string => {
        if (r.kind === 'named') return applyCase(r.name, 'pascal');
        if (r.kind === 'array') return arrayFmt.replace('{}', typeExpr(r.items));
        return typeMap[r.format ? `${r.name}:${r.format}` : r.name] ?? typeMap[r.name] ?? 'object';
      };
      for (const t of types) {
        const view = {
          name: t.name,
          description: t.description ?? '',
          names: {
            type: applyCase(t.name, 'pascal'),
            file: applyCase(t.name, naming['file'] ?? 'pascal'),
            pascal: applyCase(t.name, 'pascal'),
            camel: applyCase(t.name, 'camel'),
            snake: applyCase(t.name, 'snake'),
            kebab: applyCase(t.name, 'kebab'),
          },
          properties: t.properties.map((p) => ({
            name: p.name,
            identifier: applyCase(p.name, naming['property'] ?? 'camel'),
            type: typeExpr(p.type),
            required: p.required,
            description: p.description ?? '',
          })),
          values: t.values.map((v) => ({ value: v, identifier: applyCase(v, naming['enumMember'] ?? 'pascal') })),
        };
        const tplName = t.kind === 'enum' ? 'enum' : 'class';
        const ctx: Record<string, unknown> = {
          structogen: { version: '0.1.0' },
          set: { name: def.name, displayName: def.displayName, fileExtension: ext },
          options,
          target: { name: target.name, outputDir: target.outputDir },
          schema: { source: t.source },
          type: view,
          header: info.config.header ?? '',
        };
        try {
          const text = miniRender(tplName, resolved.templates[tplName] ?? '', ctx, resolved.templates);
          const rel = miniRender('path', `{{ type.names.file }}{{ set.fileExtension }}`, ctx, {});
          files.push({
            path: `${outputDirOf(targetName)}/${rel}`,
            content: text,
            target: targetName,
            templateSet: def.name,
            template: tplName,
          });
        } catch (e) {
          const err = e as MiniRenderError;
          diagnostics.push({
            severity: 'error',
            code: 'SG3001',
            message: `${def.name}/${err.template}: ${err.message}`,
            source: `templates/${def.name}/${err.template}.liquid`,
            pointer: err.template,
            line: err.line,
            column: err.column,
          });
        }
      }
    }
    const errors = diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`);
    const stale = request.check
      ? files.filter((f) => this.fs.get(joinPath(info.projectDir, f.path)) !== f.content).map((f) => f.path)
      : undefined;
    if (write && !request.check && errors.length === 0) {
      for (const f of files) this.fs.set(joinPath(info.projectDir, f.path), f.content);
    }
    return {
      success: errors.length === 0 && (!request.check || stale!.length === 0),
      outputFiles: files.map((f) => f.path),
      files,
      staleFiles: stale,
      diagnostics,
      errors,
    };
  }

  async preview(request: GenerateRequest): Promise<GenerateResult> {
    await this.tick();
    return this.run({ ...request, dryRun: true }, false);
  }
  async generate(request: GenerateRequest): Promise<GenerateResult> {
    await this.tick();
    return this.run(request, true);
  }

  // -- window
  minimizeWindow(): void {
    /* no-op */
  }
  toggleMaximize(): void {
    /* no-op */
  }
  closeWindow(): void {
    /* no-op */
  }
  onMaximizeChange(): () => void {
    return () => undefined;
  }
}
