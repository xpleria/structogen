import type { Context } from '../context.js';
export async function validate(ctx: Context, schemas: string[], opts: { project?: string }): Promise<number> {
  const projectFile = await ctx.projectFile(opts.project);
  if (!projectFile && !schemas.length) { ctx.err('validate requires a project or schema files.'); return 2; }
  const { engine, failed } = await ctx.engine(projectFile);
  if (failed) return 1;
  const diagnostics = await engine.validate({ projectFile, schemas });
  if (ctx.diagnostics(diagnostics)) return 1;
  ctx.out('Validation successful.');
  return 0;
}