import path from 'node:path';
import { TemplateSetError } from '@xpleria/structogen-core';
import type { Context } from '../context.js';

type Options = { project?: string; to?: string; force?: boolean };
export async function list(ctx: Context, opts: Options): Promise<number> {
  const projectFile = await ctx.projectFile(opts.project);
  const { engine, failed } = await ctx.engine(projectFile);
  if (failed) return 1;
  for (const set of await engine.listTemplateSets(projectFile)) ctx.out(`${set.name}  ${set.layers.join(', ')}`);
  return 0;
}
export async function show(ctx: Context, name: string, template: string | undefined, opts: Options): Promise<number> {
  const projectFile = await ctx.projectFile(opts.project);
  const { engine, failed } = await ctx.engine(projectFile);
  if (failed) return 1;
  const set = await engine.getTemplateSet(name, projectFile);
  if (ctx.diagnostics(set.diagnostics)) return 1;
  if (template) {
    if (!(template in set.templates)) { ctx.err(`Template not found: ${name}/${template}`); return 1; }
    ctx.io.stdout.write(set.templates[template]);
  } else {
    ctx.out(`${name}\nDisplay name: ${set.manifest.displayName ?? name}\nExtends: ${set.manifest.extends ?? '(none)'}\nOutputs: ${JSON.stringify(set.manifest.outputs ?? [])}\nOptions (defaults): ${JSON.stringify(set.manifest.options ?? {})}`);
    for (const t of Object.keys(set.templates).sort()) ctx.out(`${t}  ${set.origins[t]}`);
  }
  return 0;
}
export async function eject(ctx: Context, name: string, files: string[], opts: Options): Promise<number> {
  const projectFile = await ctx.projectFile(opts.project);
  const { engine, failed } = await ctx.engine(projectFile);
  if (failed) return 1;
  const project = projectFile ? await engine.loadProject(projectFile) : undefined;
  const dest = opts.to ? path.resolve(ctx.cwd, opts.to) : project ? path.resolve(project.projectDir, project.config.templateDirs?.[0] ?? 'templates') : path.resolve(ctx.cwd, 'templates');
  try {
    const result = await engine.ejectTemplates(name, dest, files.length ? files : undefined, opts.force, projectFile);
    for (const f of result.written) ctx.out(`Written: ${f}`);
    for (const f of result.skipped) ctx.out(`Skipped: ${f}`);
    ctx.out('Ejected files in a project template directory override built-ins.');
    return 0;
  } catch (e) {
    if (e instanceof TemplateSetError) { ctx.diagnostics(e.diagnostics); return 1; }
    throw e;
  }
}
