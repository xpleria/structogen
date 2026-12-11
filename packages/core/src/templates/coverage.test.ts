import { describe, expect, it } from 'vitest';
import { MemoryFileSystem } from '@xpleria/structogen-utils';
import { parseManifest, mergeManifests } from './manifest.js';
import { TemplateSetResolver } from './resolver.js';
import { TemplateRenderer, finalizeOutput } from './renderer.js';
import { builtinFilters } from './filters.js';
import { createTypeMapper } from './type-mapper.js';
import { ejectTemplateSet } from './eject.js';

const json = JSON.stringify;
const setup = (files: Record<string, string>) => {
  const fs = new MemoryFileSystem(files);
  return {
    fs,
    resolver: new TemplateSetResolver(fs, [
      { kind: 'project', root: '/project' },
      { kind: 'user', root: '/user' },
      {
        kind: 'plugin',
        sets: [
          { name: 'child', dir: '/plugin/child' },
          { name: 'base', dir: '/plugin/base' },
        ],
      },
    ]),
  };
};
const expectCode = async (promise: Promise<unknown>, code: string) => {
  try {
    await promise;
    expect.fail('expected error');
  } catch (e) {
    expect((e as { diagnostics: { code: string }[] }).diagnostics[0].code).toBe(code);
  }
};
describe('manifest validation', () => {
  it.each([
    'null',
    '[]',
    '{"name":42}',
    '{"options":[]}',
    '{"naming":{"type":"bad"}}',
    '{"reservedWords":[1]}',
    '{"typeMap":{"a":1}}',
    '{"typeExpressions":{"named":3}}',
    '{"outputsMode":"bad"}',
    '{"outputs":[{"template":"x","for":"object"}]}',
    '{"outputs":[{"template":"x","path":"x","for":"bad"}]}',
  ])('rejects invalid %s', (text) =>
    expect(parseManifest(text, 'x').diagnostics.some((d) => d.code === 'SG3006')).toBe(true),
  );
  it('merges nested keys, replaces outputs by default, preserves base fields', () =>
    expect(
      mergeManifests(
        {
          options: { a: 1, b: 2 },
          naming: { type: 'camel' },
          outputs: [{ template: 'a', for: 'once', path: 'x' }],
        },
        { options: { b: 3 }, naming: { file: 'snake' }, outputs: [] },
      ),
    ).toMatchObject({
      options: { a: 1, b: 3 },
      naming: { type: 'camel', file: 'snake' },
      outputs: [],
    }));
});
describe('resolution', () => {
  it('stacks three layers and lists visible sets', async () => {
    const { resolver } = setup({
      '/plugin/child/template-set.json': json({
        name: 'child',
        options: { namespace: 'old', other: true },
        outputs: [{ template: 'main', for: 'once', path: 'x' }],
      }),
      '/plugin/child/main.liquid': 'plugin',
      '/plugin/child/header.liquid': 'header',
      '/user/child/main.liquid': 'user',
      '/project/child/header.liquid': 'project',
      '/project/child/template-set.json': json({ options: { namespace: 'new' } }),
    });
    const s = await resolver.resolve('child');
    expect(s.templates).toEqual({ main: 'user', header: 'project' });
    expect(s.origins).toEqual({ main: 'user', header: 'project', 'template-set.json': 'project' });
    expect(s.manifest.options).toEqual({ namespace: 'new', other: true });
    expect(await resolver.list()).toEqual([
      { name: 'child', layers: ['project', 'user', 'plugin'] },
    ]);
  });
  it('inherits templates, overlays and merges without defaulting early', async () => {
    const { resolver } = setup({
      '/plugin/base/template-set.json': json({
        outputs: [{ template: 'main', for: 'once', path: 'x' }],
        options: { a: 1 },
        naming: { type: 'pascal' },
      }),
      '/plugin/base/main.liquid': 'base',
      '/plugin/base/partial.liquid': 'base partial',
      '/plugin/child/template-set.json': json({ extends: 'base', options: { b: 2 } }),
      '/plugin/child/main.liquid': 'child',
    });
    const s = await resolver.resolve('child');
    expect(s.templates).toEqual({ main: 'child', partial: 'base partial' });
    expect(s.manifest).toMatchObject({
      name: 'child',
      options: { a: 1, b: 2 },
      naming: { type: 'pascal', file: 'preserve' },
    });
    expect(s.manifest.extends).toBeUndefined();
  });
  it('reports cycles, missing sets and missing output templates', async () => {
    const { resolver } = setup({
      '/plugin/base/template-set.json': json({ extends: 'child' }),
      '/plugin/child/template-set.json': json({ extends: 'base' }),
    });
    await expectCode(resolver.resolve('base'), 'SG3002');
    await expectCode(resolver.resolve('missing'), 'SG3007');
    const r = setup({
      '/plugin/child/template-set.json': json({
        outputs: [{ template: 'absent', for: 'once', path: 'x' }],
      }),
    }).resolver;
    await expectCode(r.resolve('child'), 'SG3006');
  });
  it('respects a higher layer replacement even when a lower layer appends to its parent', async () => {
    const { resolver } = setup({
      '/plugin/base/template-set.json': json({
        outputs: [{ template: 'base', for: 'once', path: 'x' }],
      }),
      '/plugin/base/base.liquid': 'base',
      '/plugin/child/template-set.json': json({
        extends: 'base',
        outputsMode: 'append',
        outputs: [{ template: 'old', for: 'once', path: 'old' }],
      }),
      '/plugin/child/old.liquid': 'old',
      '/project/child/template-set.json': json({
        outputs: [{ template: 'new', for: 'once', path: 'new' }],
      }),
      '/project/child/new.liquid': 'new',
    });
    expect((await resolver.resolve('child')).manifest.outputs?.map((x) => x.template)).toEqual([
      'new',
    ]);
  });
  it('warns when no outputs are defined', async () => {
    const { resolver } = setup({ '/project/child/a.liquid': 'x' });
    expect((await resolver.resolve('child')).diagnostics).toContainEqual(
      expect.objectContaining({ code: 'SG3008' }),
    );
  });
});
describe('mapping and filters', () => {
  it('maps formats, expressions and fallbacks', () => {
    const mapper = createTypeMapper({
      name: 'x',
      typeMap: { string: 'S', 'string:uuid': 'UUID' },
      naming: { type: 'pascal' },
      typeExpressions: {
        array: 'A<{{ items }}>',
        map: 'M<{{ values }}>',
        named: 'N.{{ name }}',
        nullable: '{{ type }}?',
      },
    });
    expect(mapper.map({ kind: 'primitive', name: 'string', format: 'uuid' })).toBe('UUID');
    expect(mapper.map({ kind: 'primitive', name: 'boolean' })).toBe('boolean');
    expect(
      mapper.map({
        kind: 'array',
        items: { kind: 'map', values: { kind: 'named', name: 'hello world' } },
      }),
    ).toBe('A<M<N.HelloWorld>>');
    expect(mapper.nullable('X')).toBe('X?');
  });
  it('runs all filters and edge cases', () => {
    const f = builtinFilters({
      name: 'x',
      reservedWords: ['class'],
      escapeIdentifier: '@{{ name }}',
      typeMap: { string: 'str' },
    });
    expect(
      ['pascal_case', 'camel_case', 'snake_case', 'kebab_case', 'constant_case'].map((k) =>
        f[k]('hello world'),
      ),
    ).toEqual(['HelloWorld', 'helloWorld', 'hello_world', 'hello-world', 'HELLO_WORLD']);
    expect(f.type({ kind: 'primitive', name: 'string' })).toBe('str');
    expect(f.identifier('class')).toBe('@class');
    expect(f.identifier('Class')).toBe('Class');
    expect(f.indent('a\n\nb')).toBe('    a\n\n    b');
    expect(f.indent('a', 2)).toBe('  a');
    expect(f.comment('a  \n\nb', '// ')).toBe('// a\n//\n// b');
    expect(f.comment(undefined, '// ')).toBe('');
    expect(f.quote('a"b')).toBe('"a\\"b"');
    expect(f.quote(42)).toBe('42');
    expect(f.quote(false)).toBe('false');
    expect(f.json({ a: 1 })).toBe('{"a":1}');
  });
});
describe('rendering and eject', () => {
  it('renders include, render and layout and applies filter precedence', async () => {
    const { resolver } = setup({
      '/project/child/a.liquid':
        "{% layout 'base' %}{% block body %}{% render 'partial' %}{% include 'partial' %}{{ 'x' | custom }}{% endblock %}",
      '/project/child/base.liquid': '<{% block body %}{% endblock %}>',
      '/project/child/partial.liquid': 'P',
    });
    const set = await resolver.resolve('child');
    set.filters.custom = () => 'plugin';
    const r = new TemplateRenderer(set, { extraFilters: { custom: () => 'extra' } });
    expect(await r.renderTemplate('a', {})).toBe('<PPextra>');
    expect(await r.evaluateCondition('x', { x: 0 })).toBe(true);
    expect(await r.evaluateCondition('x', { x: false })).toBe(false);
  });
  it('reports strict filter and missing partial errors with locations', async () => {
    const { resolver } = setup({
      '/project/child/a.liquid': 'first\n{{ x | no_such_filter }}',
      '/project/child/b.liquid': "line\n{% render 'missing' %}",
    });
    const r = new TemplateRenderer(await resolver.resolve('child'));
    for (const name of ['a', 'b']) {
      try {
        await r.renderTemplate(name, {});
        expect.fail('expected failure');
      } catch (e) {
        expect((e as { diagnostic: unknown }).diagnostic).toMatchObject({
          code: 'SG3001',
          pointer: `child/${name}`,
          line: 2,
          column: 1,
        });
      }
    }
  });
  it.each([
    ['', 'lf', ''],
    ['abc\n\n', 'lf', 'abc\n'],
    ['abc\r\n\r\n', 'crlf', 'abc\r\n'],
    ['  ', 'lf', '  \n'],
  ])('finalizes %j', (input, mode, expected) =>
    expect(finalizeOutput(input, mode as 'lf' | 'crlf')).toBe(expected),
  );
  it('ejects subsets, skips and forces existing files, rejects unknown names', async () => {
    const { fs, resolver } = setup({
      '/project/child/a.liquid': 'A',
      '/project/child/partials/b.liquid': 'B',
    });
    const subset = await ejectTemplateSet(fs, resolver, 'child', '/out', { files: ['partials/b'] });
    expect(subset.written).toHaveLength(1);
    expect(await fs.pathExists('/out/child/template-set.json')).toBe(false);
    const all = await ejectTemplateSet(fs, resolver, 'child', '/out');
    expect(all.written).toHaveLength(2);
    expect(all.skipped).toHaveLength(1);
    const force = await ejectTemplateSet(fs, resolver, 'child', '/out', { force: true });
    expect(force.written).toHaveLength(3);
    await expectCode(ejectTemplateSet(fs, resolver, 'child', '/out', { files: ['bad'] }), 'SG3009');
  });
});
