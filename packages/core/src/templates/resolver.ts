import path from 'node:path';
import type { Diagnostic } from '@xpleria/structogen-common';
import type { FileSystem } from '@xpleria/structogen-utils';
import { mergeManifests, parseManifest, type TemplateSetManifest } from './manifest.js';

export type LayerKind = 'project' | 'user' | 'plugin';
export type TemplateLayer =
  | { kind: 'project' | 'user'; root: string }
  | { kind: 'plugin'; sets: Array<{ name: string; dir: string }> };
export interface ResolvedTemplateSet {
  name: string;
  manifest: TemplateSetManifest;
  templates: Record<string, string>;
  origins: Record<string, LayerKind>;
  filters: Record<string, (...args: any[]) => unknown>;
  diagnostics: Diagnostic[];
}
export class TemplateSetError extends Error {
  constructor(public diagnostics: Diagnostic[]) {
    super(diagnostics.map((d) => d.message).join('; '));
    this.name = 'TemplateSetError';
  }
}
const failure = (code: string, message: string): never => {
  throw new TemplateSetError([{ severity: 'error', code, message }]);
};
interface RawSet {
  manifest: Partial<TemplateSetManifest>;
  templates: Record<string, string>;
  origins: Record<string, LayerKind>;
  diagnostics: Diagnostic[];
}
export class TemplateSetResolver {
  constructor(
    private fs: FileSystem,
    private layers: TemplateLayer[],
    private options: { filters?: Record<string, (...args: any[]) => unknown> } = {},
  ) {}
  private async raw(name: string, stack: string[]): Promise<RawSet> {
    if (stack.includes(name))
      return failure('SG3002', `Template set inheritance cycle: ${[...stack, name].join(' -> ')}`);
    const contributions: Array<{ dir: string; kind: LayerKind }> = [];
    for (const layer of this.layers) {
      const dir =
        layer.kind === 'plugin'
          ? layer.sets.find((x) => x.name === name)?.dir
          : path.join(layer.root, name);
      if (dir && (await this.fs.isDirectory(dir))) contributions.push({ dir, kind: layer.kind });
    }
    if (!contributions.length) return failure('SG3007', `Template set not found: ${name}`);
    let manifest: Partial<TemplateSetManifest> = {};
    let templates: Record<string, string> = {};
    let origins: Record<string, LayerKind> = {};
    let diagnostics: Diagnostic[] = [];
    for (const { dir, kind } of contributions.reverse()) {
      const manifestPath = path.join(dir, 'template-set.json');
      if (await this.fs.pathExists(manifestPath)) {
        const parsed = parseManifest(await this.fs.readFile(manifestPath), manifestPath);
        diagnostics.push(...parsed.diagnostics);
        if (!parsed.manifest) throw new TemplateSetError(diagnostics);
        // A layer that supplies outputs without a mode replaces the previous list,
        // including its inheritance policy; otherwise a stale append leaks into extends.
        const overlay =
          parsed.manifest.outputs !== undefined && parsed.manifest.outputsMode === undefined
            ? { ...parsed.manifest, outputsMode: 'replace' as const }
            : parsed.manifest;
        manifest = mergeManifests(manifest, overlay);
        origins['template-set.json'] = kind;
      }
      const walk = async (directory: string, prefix: string): Promise<void> => {
        for (const entry of (await this.fs.readDir(directory)).sort()) {
          const full = path.join(directory, entry);
          const relative = prefix ? `${prefix}/${entry}` : entry;
          if (await this.fs.isDirectory(full)) await walk(full, relative);
          else if (entry.endsWith('.liquid')) {
            const key = relative.slice(0, -7);
            templates[key] = (await this.fs.readFile(full)).replace(/\r\n/g, '\n');
            origins[key] = kind;
          }
        }
      };
      await walk(dir, '');
    }
    if (manifest.extends) {
      const parent = await this.raw(manifest.extends, [...stack, name]);
      const { extends: _extends, ...child } = manifest;
      manifest = mergeManifests(parent.manifest, child);
      delete manifest.extends;
      templates = { ...parent.templates, ...templates };
      origins = { ...parent.origins, ...origins };
      diagnostics = [...parent.diagnostics, ...diagnostics];
    }
    manifest.name = name;
    return { manifest, templates, origins, diagnostics };
  }
  async resolve(name: string): Promise<ResolvedTemplateSet> {
    const result = await this.raw(name, []);
    const manifest: TemplateSetManifest = {
      name,
      newline: 'lf',
      fileExtension: '',
      options: {},
      reservedWords: [],
      typeMap: {},
      escapeIdentifier: '_{{ name }}',
      outputs: [],
      ...result.manifest,
      naming: {
        type: 'preserve',
        property: 'preserve',
        enumMember: 'preserve',
        file: 'preserve',
        ...result.manifest.naming,
      },
      typeExpressions: { named: '{{ name }}', ...result.manifest.typeExpressions },
    };
    const diagnostics = result.diagnostics;
    for (const output of manifest.outputs ?? [])
      if (!Object.prototype.hasOwnProperty.call(result.templates, output.template))
        diagnostics.push({
          severity: 'error',
          code: 'SG3006',
          message: `Output template not found: ${output.template}`,
          pointer: `${name}/${output.template}`,
        });
    if (diagnostics.some((d) => d.severity === 'error')) throw new TemplateSetError(diagnostics);
    if (!manifest.outputs?.length)
      diagnostics.push({
        severity: 'warning',
        code: 'SG3008',
        message: `Template set ${name} defines no outputs`,
      });
    return {
      name,
      manifest,
      templates: result.templates,
      origins: result.origins,
      filters: this.options.filters ?? {},
      diagnostics,
    };
  }
  async list(): Promise<Array<{ name: string; layers: LayerKind[] }>> {
    const found = new Map<string, LayerKind[]>();
    for (const layer of this.layers) {
      let names: string[];
      if (layer.kind === 'plugin') {
        names = [];
        for (const set of layer.sets) if (await this.fs.isDirectory(set.dir)) names.push(set.name);
      } else {
        names = [];
        if (await this.fs.isDirectory(layer.root))
          for (const name of await this.fs.readDir(layer.root))
            if (await this.fs.isDirectory(path.join(layer.root, name))) names.push(name);
      }
      for (const name of names) {
        const kinds = found.get(name) ?? [];
        if (!kinds.includes(layer.kind)) kinds.push(layer.kind);
        found.set(name, kinds);
      }
    }
    return [...found]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, layers]) => ({ name, layers }));
  }
}
