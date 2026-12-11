/**
 * Plugin contract (design §8). The engine only ever sees already-loaded
 * StructogenPlugin objects; loading from disk lives in node-loader.ts.
 */

export interface PluginLogger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface StructogenPluginContext {
  logger: PluginLogger;
  /** Structogen core version. */
  version: string;
}

export interface StructogenPlugin {
  /** Package name. */
  name: string;
  /** dir = absolute path of the template set folder. */
  templateSets?: Array<{ name: string; dir: string }>;
  /** Extra Liquid filters, global to every template set. */
  filters?: Record<string, (...args: any[]) => unknown>;
  initialize?(context: StructogenPluginContext): void | Promise<void>;
}

/** Same values as PluginSummary.origin in @xpleria/structogen-common. */
export type PluginOrigin = "builtin" | "project" | "user";

export interface RegisteredPlugin {
  plugin: StructogenPlugin;
  origin: PluginOrigin;
}

/** Runtime shape check used by the loader (and available to callers). */
export function isStructogenPlugin(value: unknown): value is StructogenPlugin {
  if (value === null || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  if (typeof v.name !== "string" || v.name === "") return false;
  if (v.templateSets !== undefined) {
    if (!Array.isArray(v.templateSets)) return false;
    for (const s of v.templateSets) {
      if (s === null || typeof s !== "object") return false;
      const set = s as Record<string, unknown>;
      if (typeof set.name !== "string" || typeof set.dir !== "string") return false;
    }
  }
  if (v.filters !== undefined) {
    if (v.filters === null || typeof v.filters !== "object" || Array.isArray(v.filters)) return false;
    if (!Object.values(v.filters as object).every((f) => typeof f === "function")) return false;
  }
  if (v.initialize !== undefined && typeof v.initialize !== "function") return false;
  return true;
}
