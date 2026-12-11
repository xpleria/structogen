import { describe, expect, it, vi } from 'vitest';
import { StructogenEngine } from '@xpleria/structogen-core';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StructogenPlugin } from '@xpleria/structogen-core';
import { run } from './index.js';
const mini = fileURLToPath(new URL('../../../test/fixtures/sets/mini', import.meta.url));
function harness(extraPlugins?: StructogenPlugin[]) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-cli-'));
  let out = '', err = '';
  const io = { cwd, extraPlugins, stdout: { write: (s: string) => { out += s; } }, stderr: { write: (s: string) => { err += s; } } };
  return { cwd, call: async (...args: string[]) => { out = ''; err = ''; const code = await run(args, io); return { code, out, err }; } };
}
function prepareSet(dir: string) {
  fs.cpSync(mini, dir, { recursive: true });
  const p = path.join(dir, 'type.liquid');
  fs.writeFileSync(p, `{% render 'header' %}\n` + fs.readFileSync(p, 'utf8'));
  fs.writeFileSync(path.join(dir, 'header.liquid'), 'original header');
}
describe('CLI integration', () => {
  it('reports the package version', async () => {
    const result = await harness().call('--version');
    expect(result.code).toBe(0);
    expect(result.out.trim()).toBe(createRequire(import.meta.url)('../package.json').version);
  });
  it('renders only once when generating and reports target counts', async () => {
    const h = harness();
    expect((await h.call('init', '--targets', 'mini')).code).toBe(0);
    prepareSet(path.join(h.cwd, 'templates/mini'));
    const preview = vi.spyOn(StructogenEngine.prototype, 'preview');
    const generate = vi.spyOn(StructogenEngine.prototype, 'generate');
    try {
      const result = await h.call('generate');
      expect(result.code).toBe(0);
      expect(result.out).toContain('mini: 2 file(s) written');
      expect(generate).toHaveBeenCalledTimes(1);
      expect(preview).not.toHaveBeenCalled();
    } finally { preview.mockRestore(); generate.mockRestore(); }
  });
  it('accepts targets as a comma-separated list and as repeated options', async () => {
    const shop = fileURLToPath(new URL('../../../test/fixtures/shop', import.meta.url));
    const h = harness();
    const comma = await h.call('generate', '-p', path.join(shop, 'structogen.json'), '--dry-run', '-t', 'csharp,python');
    expect(comma.code, comma.err).toBe(0);
    expect(comma.out).toContain('Order.cs');
    expect(comma.out).toContain('order.py');
    expect(comma.out).not.toContain('order.hpp');
    const repeated = await h.call('generate', '-p', path.join(shop, 'structogen.json'), '--dry-run', '-t', 'csharp', '-t', 'python');
    expect(repeated.out).toBe(comma.out);
  });
  it('generates, checks staleness and applies a project template override', async () => {
    const h = harness();
    expect((await h.call('init', '--targets', 'mini')).code).toBe(0);
    prepareSet(path.join(h.cwd, 'templates/mini'));
    const dry = await h.call('generate', '--dry-run');
    expect(dry.code).toBe(0); expect(dry.out).toContain('.txt');
    expect(fs.existsSync(path.join(h.cwd, 'generated'))).toBe(false);
    expect((await h.call('generate', '--verbose')).code).toBe(0);
    const file = path.join(h.cwd, 'generated/mini/example.txt');
    expect(fs.readFileSync(file, 'utf8')).toContain('original header');
    expect((await h.call('generate', '--check')).code).toBe(0);
    fs.appendFileSync(file, 'stale');
    const stale = await h.call('generate', '--check');
    expect(stale.code).toBe(1); expect(stale.out).toContain('example.txt');
    const dest = path.join(h.cwd, 'overrides');
    expect((await h.call('templates', 'eject', 'mini', 'header', '--to', dest)).code).toBe(0);
    fs.writeFileSync(path.join(dest, 'mini/header.liquid'), 'changed header');
    const project = path.join(h.cwd, 'structogen.json');
    const config = JSON.parse(fs.readFileSync(project, 'utf8')); config.templateDirs = ['overrides', 'templates']; fs.writeFileSync(project, JSON.stringify(config));
    expect((await h.call('generate')).code).toBe(0);
    expect(fs.readFileSync(file, 'utf8')).toContain('changed header');
  });
  it('ejects a plugin partial into the project layer', async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-cli-')); const set = path.join(base, 'mini'); prepareSet(set);
    const h = harness([{ name: 'test-plugin', templateSets: [{ name: 'mini', dir: set }] }]);
    expect((await h.call('init', '--targets', 'mini')).code).toBe(0);
    expect((await h.call('templates', 'list')).out).toContain('mini  plugin');
    expect((await h.call('templates', 'show', 'mini')).out).toContain('header  plugin');
    expect((await h.call('templates', 'show', 'mini', 'header')).out).toContain('original header');
    expect((await h.call('plugins', 'list')).out).toContain('test-plugin');
    const ejected = await h.call('templates', 'eject', 'mini', 'header');
    expect(ejected.code).toBe(0);
    expect(ejected.out).toContain('override built-ins');
    const elsewhere = await h.call('templates', 'eject', 'mini', 'header', '--to', 'parked');
    expect(elsewhere.out).toContain('is not an active template directory');
    fs.writeFileSync(path.join(h.cwd, 'templates/mini/header.liquid'), 'plugin override');
    expect((await h.call('generate')).code).toBe(0);
    expect(fs.readFileSync(path.join(h.cwd, 'generated/mini/example.txt'), 'utf8')).toContain('plugin override');
    expect((await h.call('templates', 'list')).out).toContain('project, plugin');
    expect((await h.call('templates', 'eject', 'missing')).code).toBe(1);
  });
  it('reports usage errors and broken schema diagnostics', async () => {
    const h = harness();
    expect((await h.call('generate')).code).toBe(2);
    expect((await h.call('generate', '--unknown')).code).toBe(2);
    fs.writeFileSync(path.join(h.cwd, 'broken.json'), '{broken');
    const result = await h.call('validate', 'broken.json');
    expect(result.code).toBe(1); expect(result.err).toContain('SG1001');
  });
});
