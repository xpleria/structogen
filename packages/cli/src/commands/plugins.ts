import type { Context } from '../context.js';
export async function listPlugins(ctx: Context, opts: { project?: string }): Promise<number> {
  const projectFile = await ctx.projectFile(opts.project);
  const { engine, failed } = await ctx.engine(projectFile);
  if (failed) return 1;
  for (const p of engine.listPlugins()) ctx.out(`${p.name}  ${p.origin}  ${p.templateSets.join(', ') || '(none)'}`);
  return 0;
}
