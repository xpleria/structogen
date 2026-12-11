import type { GeneratedFile } from "@xpleria/structogen-common";
import type { FileSystem } from "@xpleria/structogen-utils";
import { resolvePath } from "../project/paths.js";

/** Writes files (paths relative to `root`, '/'-separated). FileSystem.writeFile creates parents. */
export async function writeGeneratedFiles(
  fs: FileSystem,
  root: string,
  files: GeneratedFile[],
): Promise<void> {
  for (const file of files) await fs.writeFile(resolvePath(root, file.path), file.content);
}

/** Paths whose on-disk content is missing or differs from the rendered content. */
export async function findStaleFiles(
  fs: FileSystem,
  root: string,
  files: GeneratedFile[],
): Promise<string[]> {
  const stale: string[] = [];
  for (const file of files) {
    const full = resolvePath(root, file.path);
    let current: string | undefined;
    try {
      current = (await fs.pathExists(full)) ? await fs.readFile(full) : undefined;
    } catch {
      current = undefined;
    }
    if (current !== file.content) stale.push(file.path);
  }
  return stale;
}
