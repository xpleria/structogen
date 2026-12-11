import type { FileSystem } from "@xpleria/structogen-utils";
import type { PluginLogger, RegisteredPlugin, StructogenPlugin } from "../plugins/plugin-interface.js";

/** Version exposed to templates as `structogen.version` unless overridden. */
export const STRUCTOGEN_VERSION = "0.1.0";

export interface StructogenEngineOptions {
  fileSystem: FileSystem;
  /** Absolute directory that relative request paths (schemas, outputDir, project file) resolve against. */
  baseDir: string;
  /**
   * Already-loaded plugins, highest precedence first. A bare plugin counts as
   * origin 'builtin'; wrap it as { plugin, origin } to say otherwise.
   */
  plugins?: Array<StructogenPlugin | RegisteredPlugin>;
  /** The user template layer (e.g. ~/.structogen/templates). */
  userTemplateDir?: string;
  logger?: Partial<PluginLogger>;
  version?: string;
}
