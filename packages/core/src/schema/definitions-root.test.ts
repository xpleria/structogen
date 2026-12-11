import { it, expect } from 'vitest';
import { MemoryFileSystem } from '@xpleria/structogen-utils';
import { JsonSchemaParser } from './index.js';

it('reports a definitions-only root as info, a non-object root as warning', async () => {
  const parser = new JsonSchemaParser({ fileSystem: new MemoryFileSystem() });
  const defs = await parser.parseDocument('/p/common.json', {
    $defs: { Money: { type: 'object', properties: { amount: { type: 'number' } } } },
  });
  expect(defs.types.map((t) => t.name)).toEqual(['Money']);
  expect(defs.diagnostics.filter((d) => d.code === 'SG1003').map((d) => d.severity)).toEqual(['info']);

  const scalar = await parser.parseDocument('/p/scalar.json', { type: 'string', $defs: { A: { type: 'object', properties: {} } } });
  expect(scalar.diagnostics.filter((d) => d.code === 'SG1003').map((d) => d.severity)).toEqual(['warning']);
});
