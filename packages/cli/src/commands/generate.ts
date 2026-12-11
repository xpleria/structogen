import type { Context } from '../context.js';

export async function generate(ctx: Context, opts: { project?: string; schema?: string[]; target?: string[]; output?: string; dryRun?: boolean; check?: boolean; verbose?: boolean }): Promise<number> {
  const projectFile = await ctx.projectFile(opts.project);
  if (!projectFile && (!opts.schema?.length || !opts.target?.length)) { ctx.err('generate without a project requires --schema and --target.'); return 2; }
  const { engine, failed } = await ctx.engine(projectFile);
  if (failed) return 1;
  const request = { projectFile, schemas: opts.schema, targets: opts.target, outputDir: opts.output, dryRun: opts.dryRun, check: opts.check };
  const preview = await engine.preview(request);
  if (ctx.diagnostics(preview.diagnostics)) return 1;
  const result = opts.dryRun || opts.check ? preview : await engine.generate(request);
  if (!opts.dryRun && !opts.check) {
    const prior = new Set(preview.diagnostics.map(d => JSON.stringify(d)));
    if (ctx.diagnostics(result.diagnostics.filter(d => !prior.has(JSON.stringify(d))))) return 1;
  }
  if (opts.check) {
    for (const file of result.staleFiles ?? []) ctx.out(`Stale: ${file}`);
    if (!result.staleFiles?.length) ctx.out('All generated files are up to date.');
  } else {
    const counts = new Map<string, number>();
    for (const file of preview.files ?? []) { const target = file.target ?? '(unknown)'; counts.set(target, (counts.get(target) ?? 0) + 1); }
    for (const [target, count] of counts) ctx.out(`${target}: ${count} file(s) ${opts.dryRun ? 'would be written' : 'written'}`);
    if (opts.dryRun || opts.verbose) for (const file of result.outputFiles) ctx.out(`  ${file}`);
  }
  return result.success ? 0 : 1;
}
