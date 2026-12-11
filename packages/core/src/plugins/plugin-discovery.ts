import type { FileSystem } from "@xpleria/structogen-utils";
import { resolvePath } from "../project/paths.js";
import type { PluginOrigin } from "./plugin-interface.js";

export interface DiscoveredPlugin {
  /** Module specifier to load: a package name, or an absolute folder for user plugins. */
  specifier: string;
  /** Directory the specifier is resolved from. */
  fromDir: string;
  origin: PluginOrigin;
}

const PREFIX = "structogen-generator-";

/**
 * Finds plugin packages without loading them (design §8):
 * `<projectDir>/node_modules/structogen-generator-*` and `@scope/structogen-generator-*`,
 * then every folder in `userPluginDir`. Results are sorted per origin.
 */
export async function discoverPlugins(
  fs: FileSystem,
  projectDir: string,
  userPluginDir?: string,
): Promise<DiscoveredPlugin[]> {
  const found: DiscoveredPlugin[] = [];
  const modules = resolvePath(projectDir, "node_modules");
  const list = async (dir: string): Promise<string[]> => {
    try {
      return (await fs.isDirectory(dir)) ? (await fs.readDir(dir)).slice().sort() : [];
    } catch {
      return [];
    }
  };
  for (const entry of await list(modules)) {
    if (entry.startsWith(PREFIX)) {
      found.push({ specifier: entry, fromDir: projectDir, origin: "project" });
    } else if (entry.startsWith("@")) {
      for (const inner of await list(`${modules}/${entry}`)) {
        if (inner.startsWith(PREFIX))
          found.push({ specifier: `${entry}/${inner}`, fromDir: projectDir, origin: "project" });
      }
    }
  }
  if (userPluginDir) {
    for (const entry of await list(userPluginDir)) {
      const dir = resolvePath(userPluginDir, entry);
      if (await fs.isDirectory(dir)) found.push({ specifier: dir, fromDir: userPluginDir, origin: "user" });
    }
  }
  return found;
}
