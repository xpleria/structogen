// packages/utils/src/file-system.ts
/**
 * All engine IO goes through this interface so the engine runs unchanged in the
 * CLI (Node fs), the Electron main process and tests (MemoryFileSystem).
 */
export interface FileSystem {
  readFile(path: string): Promise<string>;
  /** Creates parent directories as needed. */
  writeFile(path: string, content: string): Promise<void>;
  pathExists(path: string): Promise<boolean>;
  /** Entry names (not paths) of a directory. */
  readDir(path: string): Promise<string[]>;
  /** True when the path exists and is a directory. */
  isDirectory(path: string): Promise<boolean>;
}

function normalize(p: string): string {
  let n = p.replace(/\\/g, "/").replace(/\/+/g, "/");
  if (n.length > 1 && n.endsWith("/")) n = n.slice(0, -1);
  return n;
}

/**
 * In-memory FileSystem for tests and previews. Paths are compared after
 * converting backslashes to slashes, so Windows `path.join` results work.
 */
export class MemoryFileSystem implements FileSystem {
  private readonly files = new Map<string, string>();

  constructor(initial: Record<string, string> = {}) {
    for (const [p, c] of Object.entries(initial)) this.files.set(normalize(p), c);
  }

  async readFile(path: string): Promise<string> {
    const c = this.files.get(normalize(path));
    if (c === undefined) throw Object.assign(new Error(`ENOENT: no such file '${path}'`), { code: "ENOENT" });
    return c;
  }

  async writeFile(path: string, content: string): Promise<void> {
    this.files.set(normalize(path), content);
  }

  async pathExists(path: string): Promise<boolean> {
    const n = normalize(path);
    return this.files.has(n) || (await this.isDirectory(n));
  }

  async readDir(path: string): Promise<string[]> {
    const prefix = normalize(path) + "/";
    const names = new Set<string>();
    for (const key of this.files.keys()) {
      if (key.startsWith(prefix)) names.add(key.slice(prefix.length).split("/")[0]);
    }
    if (names.size === 0) {
      throw Object.assign(new Error(`ENOENT: no such directory '${path}'`), { code: "ENOENT" });
    }
    return [...names].sort();
  }

  async isDirectory(path: string): Promise<boolean> {
    const prefix = normalize(path) + "/";
    for (const key of this.files.keys()) if (key.startsWith(prefix)) return true;
    return false;
  }

  /** All stored files (normalized path -> content), for assertions. */
  snapshot(): Record<string, string> {
    return Object.fromEntries([...this.files.entries()].sort(([a], [b]) => a.localeCompare(b)));
  }
}
