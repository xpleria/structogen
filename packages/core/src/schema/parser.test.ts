import { describe, expect, it } from 'vitest';
import { MemoryFileSystem } from '@xpleria/structogen-utils';
import { JsonSchemaParser } from './index.js';

describe('JsonSchemaParser', () => {
  it('parses a root object and its properties', async () => {
    const parser = new JsonSchemaParser({ fileSystem: new MemoryFileSystem() });
    const model = await parser.parseDocument('/proj/user.schema.json', {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string', format: 'uuid' } },
    });
    expect(model.types).toEqual([
      {
        name: 'User',
        kind: 'object',
        properties: [
          {
            name: 'id',
            type: { kind: 'primitive', name: 'string', format: 'uuid' },
            required: true,
            nullable: false,
          },
        ],
        source: '/proj/user.schema.json',
        pointer: '',
        isRoot: true,
      },
    ]);
    expect(model.diagnostics).toEqual([]);
  });
});
