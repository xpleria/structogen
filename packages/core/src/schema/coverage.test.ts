import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { MemoryFileSystem } from '@xpleria/structogen-utils';
import { JsonSchemaParser } from './index.js';

describe('schema parser coverage', () => {
  it('handles a realistic multi-file graph in deterministic order', async () => {
    const base = path.resolve('/proj/schemas');
    const files: Record<string, unknown> = {
      'order.json': {
        title: 'Order',
        type: 'object',
        required: ['customer'],
        properties: {
          customer: { $ref: './customer.json' },
          total: { $ref: './common.json#/$defs/Money' },
          status: { $ref: '#/$defs/Status' },
          created: { type: 'string', format: 'date-time' },
          id: { type: 'string', format: 'uuid' },
          note: { type: ['string', 'null'] },
          items: {
            type: 'array',
            items: { type: 'object', properties: { sku: { type: 'string' } } },
          },
          labels: { type: 'object', additionalProperties: { type: 'string' } },
        },
        $defs: { Status: { enum: ['new', 'sent'] } },
      },
      'customer.json': { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } },
      'common.json': {
        type: 'string',
        $defs: { Money: { type: 'object', properties: { amount: { type: 'number' } } } },
      },
    };
    const fs = new MemoryFileSystem(
      Object.fromEntries(
        Object.entries(files).map(([k, v]) => [path.join(base, k), JSON.stringify(v)]),
      ),
    );
    const parser = new JsonSchemaParser({ fileSystem: fs });
    const model = await parser.parseFiles([path.join(base, 'order.json')]);
    expect(model).toEqual(await parser.parseFiles([path.join(base, 'order.json')]));
    expect(model.types.map((t) => t.name)).toEqual([
      'Order',
      'OrderItemsItem',
      'Status',
      'Customer',
      'Money',
    ]);
    expect(model.types[0].properties.map((p) => p.type)).toEqual([
      { kind: 'named', name: 'Customer' },
      { kind: 'named', name: 'Money' },
      { kind: 'named', name: 'Status' },
      { kind: 'primitive', name: 'string', format: 'date-time' },
      { kind: 'primitive', name: 'string', format: 'uuid' },
      { kind: 'primitive', name: 'string' },
      { kind: 'array', items: { kind: 'named', name: 'OrderItemsItem' } },
      { kind: 'map', values: { kind: 'primitive', name: 'string' } },
    ]);
    expect(model.types[0].properties[5].nullable).toBe(true);
    expect(model.diagnostics.map((d) => d.code)).toEqual(['SG1003']);
  });
  it('handles recursive references, aliases, nullable enums and collisions', async () => {
    const parser = new JsonSchemaParser({ fileSystem: new MemoryFileSystem() });
    const m = await parser.parseDocument('/proj/tree.json', {
      title: 'Tree Node',
      type: 'object',
      properties: {
        children: { type: 'array', items: { $ref: '#' } },
        label: { $ref: '#/$defs/Alias' },
        state: { $ref: '#/definitions/State' },
        embedded: { type: 'object', properties: { n: { const: 3 } } },
        'embedded!': { enum: [1, 2.5] },
      },
      $defs: {
        Alias: { type: 'string', format: 'email' },
        TreeNodeEmbedded: { type: 'object', properties: {} },
      },
      definitions: { State: { enum: ['ok', null] } },
    });
    expect(m.types.map((t) => t.name)).toEqual([
      'TreeNode',
      'TreeNodeEmbedded',
      'TreeNodeEmbedded2',
      'TreeNodeEmbedded3',
      'State',
    ]);
    expect(m.types[0].properties[0].type).toEqual({
      kind: 'array',
      items: { kind: 'named', name: 'TreeNode' },
    });
    expect(m.types[0].properties[1].type).toEqual({
      kind: 'primitive',
      name: 'string',
      format: 'email',
    });
    expect(m.types[0].properties[2]).toMatchObject({
      type: { kind: 'named', name: 'State' },
      nullable: true,
    });
    expect(m.diagnostics.filter((d) => d.code === 'SG2002')).toHaveLength(2);
    expect(m.types[2]).toMatchObject({ enumBase: 'number', enumValues: [1, 2.5] });
  });
  it('merges allOf, preserves first position, reports cycles and retains metadata', async () => {
    const parser = new JsonSchemaParser({ fileSystem: new MemoryFileSystem() });
    const m = await parser.parseDocument('/proj/a.json', {
      allOf: [
        { properties: { a: { type: 'integer' }, b: { type: 'string' } }, required: ['a'] },
        {
          properties: {
            a: {
              type: 'number',
              minimum: 1,
              exclusiveMinimum: true,
              description: 'new',
              default: 2,
              deprecated: true,
            },
            c: { type: 'boolean' },
          },
          required: ['c'],
        },
        { $ref: '#/$defs/Loop' },
      ],
      properties: { d: { type: 'array' } },
      $defs: { Loop: { allOf: [{ $ref: '#/$defs/Loop' }] } },
    });
    expect(m.types[0].properties.map((p) => [p.name, p.required])).toEqual([
      ['a', true],
      ['b', false],
      ['c', true],
      ['d', false],
    ]);
    expect(m.types[0].properties[0]).toMatchObject({
      type: { kind: 'primitive', name: 'number' },
      constraints: { minimum: 1 },
      description: 'new',
      default: 2,
      deprecated: true,
    });
    expect(m.types[0].properties[3].type).toEqual({
      kind: 'array',
      items: { kind: 'primitive', name: 'any' },
    });
    expect(m.diagnostics.some((d) => d.code === 'SG1004')).toBe(true);
  });
  it('reports unsupported unions, ignored keywords, invalid enums and refs', async () => {
    const parser = new JsonSchemaParser({ fileSystem: new MemoryFileSystem() });
    const m = await parser.parseDocument('/proj/a.json', {
      type: 'object',
      patternProperties: {},
      if: {},
      then: {},
      else: {},
      not: {},
      dependentSchemas: {},
      dependentRequired: {},
      propertyNames: {},
      unevaluatedProperties: {},
      properties: {
        x: { oneOf: [{ type: 'string' }, { type: 'number' }] },
        y: { type: ['string', 'integer', 'null'] },
        z: { enum: ['a', 1] },
        missing: { $ref: '#/missing' },
        a: { anyOf: [{ type: 'null' }, { type: 'boolean' }] },
        b: { type: 'string', nullable: true, contains: {} },
      },
      additionalProperties: { type: 'integer' },
    });
    expect(m.diagnostics.filter((d) => d.code === 'SG2001')).toHaveLength(2);
    expect(m.diagnostics.filter((d) => d.code === 'SG2003')).toHaveLength(11);
    expect(m.diagnostics.some((d) => d.code === 'SG2004')).toBe(true);
    expect(m.diagnostics.some((d) => d.code === 'SG1002')).toBe(true);
    expect(m.types[0].properties.slice(4).map((p) => p.nullable)).toEqual([true, true]);
  });
  it('resolves escaped pointers, keeps ref sibling metadata, and reads each file once', async () => {
    const base = path.resolve('/proj/cache');
    const first = path.join(base, 'first.json');
    const second = path.join(base, 'second.json');
    class CountingFS extends MemoryFileSystem {
      reads: string[] = [];
      override async readFile(p: string): Promise<string> {
        this.reads.push(p);
        return super.readFile(p);
      }
    }
    const fs = new CountingFS({
      [first]: JSON.stringify({
        type: 'object',
        properties: {
          a: {
            $ref: './second.json#/$defs/A~1B',
            description: 'override',
            default: 42,
            deprecated: true,
            minLength: 3,
          },
          b: { $ref: './second.json#/$defs/A~1B' },
        },
      }),
      [second]: JSON.stringify({
        type: 'object',
        $defs: { 'A/B': { type: 'object', properties: { x: { type: 'boolean' } } } },
      }),
    });
    const m = await new JsonSchemaParser({ fileSystem: fs }).parseFiles([first, second]);
    expect(fs.reads).toHaveLength(2);
    expect(m.types.map((t) => t.name)).toEqual(['First', 'Second', 'A/B']);
    expect(m.types[0].properties[0]).toEqual({
      name: 'a',
      type: { kind: 'named', name: 'A/B' },
      required: false,
      nullable: false,
      description: 'override',
      default: 42,
      deprecated: true,
    });
    expect(m.types[2].pointer).toBe('/$defs/A~1B');
  });
  it('inlines map aliases and creates named map value types', async () => {
    const m = await new JsonSchemaParser({ fileSystem: new MemoryFileSystem() }).parseDocument(
      '/proj/a.json',
      {
        type: 'object',
        properties: { lookup: { $ref: '#/$defs/Lookup' } },
        $defs: {
          Lookup: {
            type: 'object',
            additionalProperties: { type: 'object', properties: { id: { type: 'integer' } } },
          },
        },
      },
    );
    expect(m.types[0].properties[0].type).toEqual({
      kind: 'map',
      values: { kind: 'named', name: 'ALookupValue' },
    });
    expect(m.types.map((t) => t.name)).toEqual(['A', 'ALookupValue']);
  });
  it('skips unreadable and invalid files and processes definitions of primitive roots', async () => {
    const fs = new MemoryFileSystem({
      '/proj/bad.json': '{',
      '/proj/good.json': JSON.stringify({ type: 'array', $defs: { Thing: { type: 'object' } } }),
    });
    const m = await new JsonSchemaParser({ fileSystem: fs }).parseFiles([
      '/proj/missing.json',
      '/proj/bad.json',
      '/proj/good.json',
    ]);
    expect(m.diagnostics.filter((d) => d.code === 'SG1001')).toHaveLength(2);
    expect(m.diagnostics.some((d) => d.code === 'SG1003')).toBe(true);
    expect(m.types.map((t) => t.name)).toEqual(['Thing']);
  });
});
