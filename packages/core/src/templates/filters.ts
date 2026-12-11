import { camelCase, constantCase, kebabCase, pascalCase, snakeCase } from '../naming/case.js';
import type { TypeRef } from '@xpleria/structogen-common';
import type { TemplateSetManifest } from './manifest.js';
import { createTypeMapper, escapeIdentifier } from './type-mapper.js';

export function builtinFilters(
  manifest: TemplateSetManifest,
): Record<string, (...args: any[]) => unknown> {
  const mapper = createTypeMapper(manifest);
  return {
    pascal_case: pascalCase,
    camel_case: camelCase,
    snake_case: snakeCase,
    kebab_case: kebabCase,
    constant_case: constantCase,
    type: (ref: TypeRef) => mapper.map(ref),
    identifier: (name: string) => escapeIdentifier(manifest, name),
    indent: (value: unknown, n = 4) =>
      String(value ?? '')
        .split('\n')
        .map((line) => (line.trim() ? ' '.repeat(Math.max(0, Number(n))) + line : line))
        .join('\n'),
    comment: (value: unknown, prefix = '') =>
      value == null || value === ''
        ? ''
        : String(value)
            .split('\n')
            .map((line) => `${prefix}${line}`.trimEnd())
            .join('\n'),
    quote: (value: unknown) => (typeof value === 'string' ? JSON.stringify(value) : String(value)),
    json: (value: unknown) => JSON.stringify(value),
  };
}
