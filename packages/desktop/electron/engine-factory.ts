import os from 'node:os';
import path from 'node:path';
import {
  StructogenEngine,
  loadProjectPlugins,
  formatDiagnostic,
  type RegisteredPlugin,
  type StructogenPlugin,
} from '@xpleria/structogen-core';
import type { FileSystem } from '@xpleria/structogen-utils';

export interface EngineFactoryOptions {
  fs: FileSystem;
  /** Built-in plugins, registered after the project/discovered ones. */
  builtins: RegisteredPlugin[];
  /** Usually ~/.structogen/plugins. */
  userPluginDir: string;
  /** Usually ~/.structogen/templates. */
  userTemplateDir: string;
  version: string;
  /** Base dir for requests without a project; defaults to the home directory. */
  baseDir?: string;
  warn?: (message: string) => void;
}

/**
 * Builds engines the way the CLI does: project/discovered plugins first, then the
 * built-ins. One engine per project file (callers cache them).
 */
export function createEngineFactory(options: EngineFactoryOptions): (projectFile?: string) => Promise<StructogenEngine> {
  const baseDir = options.baseDir ?? os.homedir();
  const warn = options.warn ?? ((m: string) => console.warn(m));
  return async (projectFile?: string) => {
    const probe = new StructogenEngine({ fileSystem: options.fs, baseDir });
    const project = projectFile ? await probe.loadProject(projectFile) : undefined;
    const loaded = project?.config.plugins?.length === 0
      ? { plugins: [] as RegisteredPlugin[], diagnostics: [] }
      : await loadProjectPlugins({
          fileSystem: options.fs,
          projectDir: project?.projectDir ?? baseDir,
          explicit: project?.config.plugins,
          userPluginDir: options.userPluginDir,
        });
    for (const d of loaded.diagnostics) warn(formatDiagnostic(d));
    return new StructogenEngine({
      fileSystem: options.fs,
      baseDir,
      plugins: [...loaded.plugins, ...options.builtins],
      userTemplateDir: options.userTemplateDir,
      version: options.version,
    });
  };
}

/**
 * Re-registers built-in plugins with their template-set dirs rewritten by `locate`.
 * Needed because webpack bundles the generators, so their import.meta.url-based
 * template paths do not point at real folders.
 */
export function relocateBuiltins(
  plugins: StructogenPlugin[],
  locate: (pluginName: string, setName: string) => string,
): RegisteredPlugin[] {
  return plugins.map((plugin) => ({
    origin: 'builtin' as const,
    plugin: {
      ...plugin,
      templateSets: (plugin.templateSets ?? []).map((s) => ({ ...s, dir: locate(plugin.name, s.name) })),
    },
  }));
}

/** Template dir of a built-in set: packaged -> <resources>/templates/<set>; dev -> the generator package's folder. */
export function builtinTemplateLocator(opts: {
  packaged: boolean;
  resourcesPath: string;
  /** Dev only: the `packages/generators` directory. */
  generatorsDir: string;
}): (pluginName: string, setName: string) => string {
  return (pluginName, setName) => {
    if (opts.packaged) return path.join(opts.resourcesPath, 'templates', setName);
    const pkg = pluginName.split('/').pop() ?? pluginName; // structogen-generator-csharp
    return path.join(opts.generatorsDir, pkg, 'templates', setName);
  };
}
