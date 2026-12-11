import { describe, expect, it } from 'vitest';
import { mergeManifests, parseManifest } from './manifest.js';

describe('manifests', () => {
  it('validates malformed manifests and warns about unknown keys', () => {
    expect(parseManifest('{', 'bad').diagnostics[0].code).toBe('SG3006');
    expect(parseManifest('{"unknown":1}', 'x').diagnostics[0].code).toBe('SG3005');
    expect(parseManifest('{"outputs":[{"for":"wrong"}]}', 'x').diagnostics[0].code).toBe('SG3006');
  });
  it('merges append outputs in place and unions words', () => {
    const base = {
      reservedWords: ['a'],
      outputs: [{ template: 'a', for: 'object' as const, path: 'old' }],
    };
    const over = {
      reservedWords: ['a', 'b'],
      outputsMode: 'append' as const,
      outputs: [
        { template: 'a', for: 'object' as const, path: 'new' },
        { template: 'b', for: 'once' as const, path: 'b' },
      ],
    };
    expect(mergeManifests(base, over)).toMatchObject({
      reservedWords: ['a', 'b'],
      outputs: [{ path: 'new' }, { path: 'b' }],
    });
  });
});
