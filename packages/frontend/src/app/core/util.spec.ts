import { buildFileTree, flattenTree, formatDiagnostic, formatLocation, sortDiagnostics, relativeTo, baseName, dirName, joinPath, severityIcon, trimTrailingSlashes } from './util';
import { parseOptionsJson } from '../ui/targets-view';

describe('buildFileTree', () => {
  it('nests folders, sorts folders first, collapses single-child chains', () => {
    const tree = buildFileTree(['generated/csharp/User.cs', 'generated/csharp/Order.cs', 'web/src/models/user.ts', 'index.ts']);
    expect(tree.map((n) => n.name)).toEqual(['generated/csharp', 'web/src/models', 'index.ts']);
    expect(tree[0]!.isDir).toBe(true);
    expect(tree[0]!.path).toBe('generated/csharp');
    expect(tree[0]!.children.map((c) => c.name)).toEqual(['Order.cs', 'User.cs']);
    expect(tree[2]!.isDir).toBe(false);
  });

  it('does not collapse a folder with several children', () => {
    const tree = buildFileTree(['a/b/x.ts', 'a/c/y.ts']);
    expect(tree).toHaveLength(1);
    expect(tree[0]!.name).toBe('a');
    expect(tree[0]!.children.map((c) => c.name)).toEqual(['b', 'c']);
  });

  it('accepts backslashes and is empty for no files', () => {
    const tree = buildFileTree(['a\\b.ts']);
    expect(tree[0]!.name).toBe('a');
    expect(tree[0]!.children[0]!.path).toBe('a/b.ts');
    expect(buildFileTree([])).toEqual([]);
  });

  it('flattens honoring collapsed folders', () => {
    const tree = buildFileTree(['a/b/x.ts', 'a/c/y.ts']);
    expect(flattenTree(tree, new Set()).map((f) => `${f.depth}:${f.node.name}`)).toEqual(['0:a', '1:b', '2:x.ts', '1:c', '2:y.ts']);
    expect(flattenTree(tree, new Set(['a/b'])).map((f) => f.node.name)).toEqual(['a', 'b', 'c', 'y.ts']);
    expect(flattenTree(tree, new Set(['a'])).map((f) => f.node.name)).toEqual(['a']);
  });
});

describe('diagnostics formatting', () => {
  it('formats source:line:col', () => {
    expect(formatLocation({ severity: 'error', code: 'X', message: '', source: 'a.json', line: 3, column: 7 })).toBe('a.json:3:7');
    expect(formatLocation({ severity: 'error', code: 'X', message: '', source: 'a.json', line: 3 })).toBe('a.json:3');
    expect(formatLocation({ severity: 'error', code: 'X', message: '', source: 'a.json', pointer: '/p' })).toBe('a.json#/p');
    expect(formatLocation({ severity: 'error', code: 'X', message: '', pointer: 'class' })).toBe('class');
    expect(formatLocation({ severity: 'info', code: 'X', message: '' })).toBe('');
  });

  it('builds a view with icon, code and message', () => {
    const v = formatDiagnostic({ severity: 'warning', code: 'SG1050', message: 'm', source: 's', line: 1, column: 2 });
    expect(v).toEqual({ severity: 'warning', icon: severityIcon('warning'), code: 'SG1050', location: 's:1:2', message: 'm' });
    expect(new Set(['error', 'warning', 'info'].map((s) => severityIcon(s as 'error')))).toHaveProperty('size', 3);
  });

  it('sorts errors before warnings before info, stably', () => {
    const mk = (severity: 'error' | 'warning' | 'info', code: string) => ({ severity, code, message: '' });
    const sorted = sortDiagnostics([mk('info', 'a'), mk('warning', 'b'), mk('error', 'c'), mk('warning', 'd'), mk('error', 'e')]);
    expect(sorted.map((d) => d.code)).toEqual(['c', 'e', 'b', 'd', 'a']);
  });
});

describe('path helpers', () => {
  it('works with both separators', () => {
    expect(baseName('C:\\x\\y\\structogen.json')).toBe('structogen.json');
    expect(dirName('/a/b/c.json')).toBe('/a/b');
    expect(joinPath('/a/', 'b//c')).toBe('/a/b/c');
    expect(relativeTo('/p/proj', '/p/proj/schemas/a.json')).toBe('schemas/a.json');
    expect(relativeTo('/p/proj', '/other/a.json')).toBe('/other/a.json');
  });
});

describe('parseOptionsJson', () => {
  it('accepts objects and blank, rejects others', () => {
    expect(parseOptionsJson('{"a":1}').value).toEqual({ a: 1 });
    expect(parseOptionsJson('  ').value).toEqual({});
    expect(parseOptionsJson('[1]').error).toMatch(/object/);
    expect(parseOptionsJson('{').error).toBeTruthy();
  });
});

describe('trimTrailingSlashes', () => {
  it('strips only trailing slashes, in linear time', () => {
    expect(trimTrailingSlashes('a/b///')).toBe('a/b');
    expect(trimTrailingSlashes('/a/b')).toBe('/a/b');
    expect(trimTrailingSlashes('///')).toBe('');
    expect(relativeTo('C:/proj///', 'C:/proj/x.ts')).toBe('x.ts');
    const hostile = '/'.repeat(200_000) + 'x';
    const t0 = Date.now();
    expect(trimTrailingSlashes(hostile)).toBe(hostile);
    expect(Date.now() - t0).toBeLessThan(200);
  });
});
