import { Command, CommanderError } from 'commander';
import { Context, version, type IO } from './context.js';
import { init } from './commands/init.js';
import { generate } from './commands/generate.js';
import { validate } from './commands/validate.js';
import * as templates from './commands/templates.js';
import { listPlugins } from './commands/plugins.js';

export async function run(argv: string[], io: IO = { stdout: process.stdout, stderr: process.stderr }): Promise<number> {
  const ctx = new Context(io);
  let status = 0;
  const program = new Command().name('structogen').description('Generate code from JSON Schema').version(version).exitOverride();
  program.configureOutput({ writeOut: s => { io.stdout.write(s); }, writeErr: s => { io.stderr.write(s); } });
  program.addHelpText('after', '\nExamples:\n  structogen init --targets typescript,csharp\n  structogen generate --check\n  structogen templates show typescript\n');
  program.command('init').option('--targets <targets>').option('--force').option('--dir <dir>').action(async opts => { status = await init(ctx, opts); });
  program.command('generate').option('-p, --project <file>').option('-s, --schema <path>', 'schema file; repeatable or comma-separated', collect).option('-o, --output <dir>').option('-t, --target <target>', 'target name; repeatable or comma-separated', collect).option('--dry-run').option('--check').option('-v, --verbose').action(async opts => { status = await generate(ctx, opts); });
  program.command('validate').argument('[schema...]').option('-p, --project <file>').action(async (schemas, opts) => { status = await validate(ctx, schemas, opts); });
  const t = program.command('templates');
  t.command('list').option('-p, --project <file>').action(async opts => { status = await templates.list(ctx, opts); });
  t.command('show').argument('<set>').argument('[template]').option('-p, --project <file>').action(async (name, template, opts) => { status = await templates.show(ctx, name, template, opts); });
  t.command('eject').argument('<set>').argument('[template...]').option('--to <dir>').option('--force').option('-p, --project <file>').action(async (name, files, opts) => { status = await templates.eject(ctx, name, files, opts); });
  program.command('plugins').command('list').option('-p, --project <file>').action(async opts => { status = await listPlugins(ctx, opts); });
  try { await program.parseAsync(argv, { from: 'user' }); return status; }
  catch (e) {
    if (e instanceof CommanderError) return e.exitCode === 0 ? 0 : 2;
    ctx.err(e instanceof Error ? e.message : String(e));
    return 1;
  }
}
// Repeatable option; each value may also be a comma-separated list (-t a,b -t c).
function collect(value: string, previous: string[] = []): string[] {
  return previous.concat(value.split(",").map((v) => v.trim()).filter(Boolean));
}
