/**
 * The only file that touches Node's module system. Everything else in core takes
 * already-loaded StructogenPlugin objects.
 */
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import type { Diagnostic } from "@xpleria/structogen-common";
import type { FileSystem } from "@xpleria/structogen-utils";
import { discoverPlugins } from "./plugin-discovery.js";
import {
  isStructogenPlugin,
  type RegisteredPlugin,
  type StructogenPlugin,
} from "./plugin-interface.js";

export interface LoadedPluginModule {
  plugin?: StructogenPlugin;
  diagnostics: Diagnostic[];
}

/**
 * Loads one plugin module. Resolution uses createRequire(fromDir/…).resolve; the
 * default export or a named export `plugin` must be a StructogenPlugin.
 * Never throws: SG5002 (error) cannot resolve/import, SG5001 (error) invalid shape.
 */
/** Strips trailing '/' characters. A loop, not /\/+$/, which backtracks polynomially (CodeQL js/polynomial-redos). */
export function trimTrailingSlashes(p: string): string {
  let end = p.length;
  while (end > 0 && p.charCodeAt(end - 1) === 47 /* '/' */) end--;
  return p.slice(0, end);
}

export async function loadPluginModule(specifier: string, fromDir: string): Promise<LoadedPluginModule> {
  const fail = (code: string, message: string): LoadedPluginModule => ({
    diagnostics: [{ severity: "error", code, message, source: specifier }],
  });
  let resolved: string;
  try {
    const base = trimTrailingSlashes(fromDir.replace(/\\/g, "/"));
    resolved = createRequire(`${base}/noop.js`).resolve(specifier);
  } catch (e) {
    return fail("SG5002", `Cannot resolve plugin '${specifier}' from ${fromDir}: ${errorText(e)}`);
  }
  let mod: Record<string, unknown>;
  try {
    mod = (await import(/* @vite-ignore */ pathToFileURL(resolved).href)) as Record<string, unknown>;
  } catch (e) {
    return fail("SG5002", `Cannot load plugin '${specifier}': ${errorText(e)}`);
  }
  const candidates = [mod.default, (mod.default as Record<string, unknown> | undefined)?.plugin, mod.plugin];
  const plugin = candidates.find(isStructogenPlugin);
  if (!plugin) {
    return fail(
      "SG5001",
      `Plugin '${specifier}' must export a StructogenPlugin ({ name, templateSets?, filters?, initialize? }) as default or as 'plugin'`,
    );
  }
  return { plugin, diagnostics: [] };
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export interface LoadProjectPluginsOptions {
  fileSystem: FileSystem;
  projectDir: string;
  /** `plugins` of the project file; when present, automatic discovery is skipped. */
  explicit?: string[];
  /** e.g. ~/.structogen/plugins (only scanned when discovery runs). */
  userPluginDir?: string;
}

/**
 * Explicit project plugins (origin 'project'; failures are errors) or, when none are
 * listed, discovered ones (failures downgraded to SG5002 warnings).
 */
export async function loadProjectPlugins(
  options: LoadProjectPluginsOptions,
): Promise<{ plugins: RegisteredPlugin[]; diagnostics: Diagnostic[] }> {
  const plugins: RegisteredPlugin[] = [];
  const diagnostics: Diagnostic[] = [];
  if (options.explicit !== undefined) {
    for (const specifier of options.explicit) {
      const r = await loadPluginModule(specifier, options.projectDir);
      diagnostics.push(...r.diagnostics);
      if (r.plugin) plugins.push({ plugin: r.plugin, origin: "project" });
    }
    return { plugins, diagnostics };
  }
  for (const d of await discoverPlugins(options.fileSystem, options.projectDir, options.userPluginDir)) {
    const r = await loadPluginModule(d.specifier, d.fromDir);
    for (const diag of r.diagnostics) {
      diagnostics.push({ ...diag, code: "SG5002", severity: "warning" });
    }
    if (r.plugin) plugins.push({ plugin: r.plugin, origin: d.origin });
  }
  return { plugins, diagnostics };
}
