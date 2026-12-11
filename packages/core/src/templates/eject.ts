import path from 'node:path';
import type { FileSystem } from '@xpleria/structogen-utils';
import { TemplateSetError, TemplateSetResolver } from './resolver.js';
export async function ejectTemplateSet(
  fs: FileSystem,
  resolver: TemplateSetResolver,
  name: string,
  destRoot: string,
  options: { files?: string[]; force?: boolean } = {},
): Promise<{ written: string[]; skipped: string[] }> {
  const set = await resolver.resolve(name);
  const names = options.files ?? Object.keys(set.templates).sort();
  for (const file of names)
    if (!Object.prototype.hasOwnProperty.call(set.templates, file))
      throw new TemplateSetError([
        {
          severity: 'error',
          code: 'SG3009',
          message: `Template not found in set ${name}: ${file}`,
        },
      ]);
  const written: string[] = [];
  const skipped: string[] = [];
  const write = async (target: string, content: string) => {
    if (!options.force && (await fs.pathExists(target))) skipped.push(target);
    else {
      await fs.writeFile(target, content);
      written.push(target);
    }
  };
  for (const file of names)
    await write(path.join(destRoot, name, ...file.split('/')) + '.liquid', set.templates[file]);
  if (options.files === undefined) {
    const { extends: _extends, ...manifest } = set.manifest;
    await write(
      path.join(destRoot, name, 'template-set.json'),
      JSON.stringify(manifest, null, 2) + '\n',
    );
  }
  return { written, skipped };
}
