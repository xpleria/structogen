import fs from 'node:fs/promises';
import path from 'node:path';
import { createProjectConfig } from '@xpleria/structogen-core';
import type { Context } from '../context.js';

export async function init(ctx: Context, opts: { targets?: string; force?: boolean; dir?: string }): Promise<number> {
  const dir = path.resolve(ctx.cwd, opts.dir ?? '.');
  const file = path.join(dir, 'structogen.json');
  if (!opts.force && await ctx.fs.pathExists(file)) { ctx.err(`${file} already exists; use --force to overwrite.`); return 1; }
  const targets = (opts.targets ?? 'typescript').split(',').map(s => s.trim()).filter(Boolean);
  if (!targets.length) { ctx.err('At least one target is required.'); return 2; }
  const schemas = path.join(dir, 'schemas');
  await fs.mkdir(schemas, { recursive: true });
  if (!(await fs.readdir(schemas)).some(n => n.toLowerCase().endsWith('.json'))) {
    await ctx.fs.writeFile(path.join(schemas, 'example.schema.json'), JSON.stringify({ title: 'Example', type: 'object', properties: { name: { type: 'string' }, status: { type: 'string', enum: ['active', 'inactive'] }, tags: { type: 'array', items: { type: 'string' } } }, required: ['name'] }, null, 2) + '\n');
  }
  await ctx.fs.writeFile(file, JSON.stringify(createProjectConfig(targets), null, 2) + '\n');
  ctx.out(`Created ${file}\nNext: edit schemas and run structogen generate.`);
  return 0;
}
