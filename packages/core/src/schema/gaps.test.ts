import { it, expect } from 'vitest';
import path from 'node:path';
import { MemoryFileSystem } from '@xpleria/structogen-utils';
import { JsonSchemaParser } from './index.js';

it('reports ignored keywords in unsupported and alias subtrees once', async () => {
  const parser = new JsonSchemaParser({ fileSystem: new MemoryFileSystem() });
  const model = await parser.parseDocument('/p/root.json', {
    type: 'object', properties: {
      x: { oneOf: [{ type: 'string', not: { contains: {} } }, { type: 'number' }] },
      y: { type: 'array', items: { type: 'string', if: {} } },
      z: { $ref: '#/$defs/Alias' },
    }, $defs: { Alias: { type: 'string', then: {} } },
  });
  expect(model.diagnostics.filter(d => d.code === 'SG2003').map(d => d.pointer)).toEqual(expect.arrayContaining([
    '/properties/x/oneOf/0/not', '/properties/x/oneOf/0/not/contains',
    '/properties/y/items/if', '/$defs/Alias/then',
  ]));
  expect(model.diagnostics.filter(d => d.code === 'SG2003')).toHaveLength(4);
});

it('uses the inline location name for forward local property references', async () => {
  const model = await new JsonSchemaParser({ fileSystem: new MemoryFileSystem() }).parseDocument('/p/root.json', {
    type: 'object', properties: {
      ref: { $ref: '#/properties/address' },
      address: { type: 'object', properties: { city: { type: 'string' } } },
      enumRef: { $ref: '#/$defs/A/properties/status' },
    }, $defs: { A: { type: 'object', properties: { status: { enum: ['a'] } } } },
  });
  expect(model.types.map(t => t.name)).toEqual(['Root', 'RootAddress', 'A', 'AStatus']);
  expect(model.types[0].properties.map(p => p.type)).toEqual([
    { kind: 'named', name: 'RootAddress' }, { kind: 'named', name: 'RootAddress' },
    { kind: 'named', name: 'AStatus' },
  ]);
  expect(model.diagnostics.filter(d => d.code === 'SG2002')).toHaveLength(0);
});

it('orders allOf inline types by merge discovery, not keyword position', async () => {
  const model = await new JsonSchemaParser({ fileSystem: new MemoryFileSystem() }).parseDocument('/p/root.json', {
    properties: { own: { type: 'object', properties: {} } },
    allOf: [{ properties: { merged: { type: 'object', properties: {} } } }],
  });
  expect(model.types.map(t => t.name)).toEqual(['Root', 'RootMerged', 'RootOwn']);
});

it('assigns collisions to the later type in output order', async () => {
  const base = path.resolve('/p');
  const first = path.join(base, 'first.json');
  const second = path.join(base, 'second.json');
  const fs = new MemoryFileSystem({
    [first]: JSON.stringify({ type: 'object', properties: {
      ref: { $ref: './second.json#/properties/thing' },
      thing: { type: 'object', properties: {} },
    } }),
    [second]: JSON.stringify({ title: 'First', type: 'object', properties: { thing: { type: 'object', properties: {} } } }),
  });
  const model = await new JsonSchemaParser({ fileSystem: fs }).parseFiles([first]);
  expect(model.types.map(t => t.name)).toEqual(['First', 'FirstThing', 'First2', 'FirstThing2']);
});

it('orders external alias inline types after the external root and deduplicates allOf locations', async () => {
  const base = path.resolve('/p');
  const first = path.join(base, 'first.json');
  const second = path.join(base, 'second.json');
  const fs = new MemoryFileSystem({
    [first]: JSON.stringify({ type: 'object', properties: { a: { $ref: './second.json#/$defs/Alias' } }, allOf: [{ $ref: './second.json#/$defs/Base' }] }),
    [second]: JSON.stringify({ type: 'object', $defs: { Alias: { type: 'array', items: { type: 'object', properties: {} } }, Base: { type: 'object', properties: { nested: { type: 'object', properties: {} } } } } }),
  });
  const model = await new JsonSchemaParser({ fileSystem: fs }).parseFiles([first]);
  expect(model.types.map(t => [t.name, t.pointer])).toEqual([
    ['First', ''], ['Second', ''], ['FirstAItem', '/$defs/Alias/items'], ['Base', '/$defs/Base'], ['FirstNested', '/$defs/Base/properties/nested'],
  ]);
  expect(model.diagnostics.filter(d => d.code === 'SG2002')).toHaveLength(0);
});
