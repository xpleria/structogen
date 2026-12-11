import { describe, expect, it } from 'vitest';
import { MemoryFileSystem } from '@xpleria/structogen-utils';
import { TemplateSetResolver } from './resolver.js';
import { TemplateRenderer, finalizeOutput } from './renderer.js';
import { createTypeMapper } from './type-mapper.js';
import { ejectTemplateSet } from './eject.js';

describe('template engine', () => {
  it('resolves layered overrides and renders partials', async () => {
    const fs = new MemoryFileSystem({
      '/plugin/template-set.json': JSON.stringify({
        name: 'demo',
        outputs: [{ template: 'main', for: 'once', path: 'a' }],
        options: { namespace: 'base' },
      }),
      '/plugin/main.liquid': "{% render 'header' %}",
      '/plugin/header.liquid': 'base',
      '/project/demo/header.liquid': 'project\r\n',
      '/project/demo/template-set.json': '{"options":{"namespace":"child"}}',
    });
    const resolver = new TemplateSetResolver(fs, [
      { kind: 'project', root: '/project' },
      { kind: 'plugin', sets: [{ name: 'demo', dir: '/plugin' }] },
    ]);
    const set = await resolver.resolve('demo');
    expect(set.manifest.options).toEqual({ namespace: 'child' });
    expect(set.origins).toMatchObject({
      main: 'plugin',
      header: 'project',
      'template-set.json': 'project',
    });
    expect(await new TemplateRenderer(set).renderTemplate('main', {})).toBe('project\n');
    expect((await ejectTemplateSet(fs, resolver, 'demo', '/out')).written).toHaveLength(3);
  });
  it('maps nested types and normalizes output', () => {
    const mapper = createTypeMapper({
      name: 'x',
      naming: { type: 'pascal' },
      typeExpressions: { nullable: '{{ type }}?' },
    });
    expect(
      mapper.map({
        kind: 'array',
        items: { kind: 'map', values: { kind: 'named', name: 'user id' } },
      }),
    ).toBe('Record<string, UserId>[]');
    expect(mapper.nullable('X')).toBe('X?');
    expect(finalizeOutput('x\r\n\n', 'crlf')).toBe('x\r\n');
  });
});
