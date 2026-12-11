import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { StructogenEngine, loadProjectPlugins, formatDiagnostic, type StructogenPlugin, type RegisteredPlugin } from '@xpleria/structogen-core';
import type { Diagnostic } from '@xpleria/structogen-common';
import csharp from '@xpleria/structogen-generator-csharp';
import typescript from '@xpleria/structogen-generator-typescript';
import javascript from '@xpleria/structogen-generator-javascript';
import python from '@xpleria/structogen-generator-python';
import java from '@xpleria/structogen-generator-java';
import cpp from '@xpleria/structogen-generator-cpp';
import { NodeFileSystem } from './node-file-system.js';

export interface IO {
  stdout: { write(s: string): unknown };
  stderr: { write(s: string): unknown; isTTY?: boolean };
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  extraPlugins?: Array<StructogenPlugin | RegisteredPlugin>;
}
export const version: string = createRequire(import.meta.url)('../package.json').version;
export class Context {
  readonly cwd: string;
  readonly fs = new NodeFileSystem();
  constructor(readonly io: IO) { this.cwd = path.resolve(io.cwd ?? process.cwd()); }
  out(s: string): void { this.io.stdout.write(s + '\n'); }
  err(s: string): void { this.io.stderr.write(s + '\n'); }
  diagnostics(ds: Diagnostic[]): boolean {
    for (const d of ds) {
      let text = formatDiagnostic(d);
      if (this.io.stderr.isTTY && (this.io.env ?? process.env).NO_COLOR === undefined) text = `\x1b[${d.severity === 'error' ? '31' : '33'}m${text}\x1b[0m`;
      this.err(text);
    }
    return ds.some(d => d.severity === 'error');
  }
  async projectFile(explicit?: string): Promise<string | undefined> {
    if (explicit) return path.resolve(this.cwd, explicit);
    const p = path.join(this.cwd, 'structogen.json');
    return await this.fs.pathExists(p) ? p : undefined;
  }
  async engine(projectFile?: string): Promise<{ engine: StructogenEngine; failed: boolean }> {
    const initial = new StructogenEngine({ fileSystem: this.fs, baseDir: this.cwd });
    const project = projectFile ? await initial.loadProject(projectFile) : undefined;
    if (project?.diagnostics.some(d => d.severity === 'error')) { this.diagnostics(project.diagnostics); return { engine: initial, failed: true }; }
    const loaded = project?.config.plugins?.length === 0
      ? { plugins: [], diagnostics: [] }
      : await loadProjectPlugins({ fileSystem: this.fs, projectDir: project?.projectDir ?? this.cwd, explicit: project?.config.plugins, userPluginDir: path.join(os.homedir(), '.structogen', 'plugins') });
    const failed = this.diagnostics(loaded.diagnostics);
    const engine = new StructogenEngine({ fileSystem: this.fs, baseDir: this.cwd, plugins: [...loaded.plugins, ...(this.io.extraPlugins ?? []), ...[csharp, typescript, javascript, python, java, cpp].map(plugin => ({ plugin, origin: 'builtin' as const }))], userTemplateDir: path.join(os.homedir(), '.structogen', 'templates'), version });
    return { engine, failed };
  }
}
