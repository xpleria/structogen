import fs from 'fs/promises';
import path from 'path';
import type { FileSystem } from '@xpleria/structogen-utils';

/** FileSystem the handlers need: the engine's read/write surface plus deletion. */
export interface HandlerFileSystem extends FileSystem {
  /** Deletes a file; resolves quietly when it does not exist. */
  removeFile(filePath: string): Promise<void>;
  /** Removes a directory only if it is empty; returns whether it was removed. */
  removeDirIfEmpty(dirPath: string): Promise<boolean>;
}

export class NodeFileSystem implements HandlerFileSystem {
  readFile(p: string): Promise<string> {
    return fs.readFile(p, 'utf8');
  }

  async writeFile(p: string, content: string): Promise<void> {
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, content, 'utf8');
  }

  async pathExists(p: string): Promise<boolean> {
    try {
      await fs.access(p);
      return true;
    } catch {
      return false;
    }
  }

  readDir(p: string): Promise<string[]> {
    return fs.readdir(p);
  }

  async isDirectory(p: string): Promise<boolean> {
    try {
      return (await fs.stat(p)).isDirectory();
    } catch {
      return false;
    }
  }

  async removeFile(p: string): Promise<void> {
    await fs.rm(p, { force: true });
  }

  async removeDirIfEmpty(p: string): Promise<boolean> {
    try {
      await fs.rmdir(p); // fails with ENOTEMPTY / ENOENT otherwise
      return true;
    } catch {
      return false;
    }
  }
}
