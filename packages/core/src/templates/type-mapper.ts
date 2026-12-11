import { Liquid, type Template } from 'liquidjs';
import type { TypeRef } from '@xpleria/structogen-common';
import { applyCase } from '../naming/case.js';
import type { TemplateSetManifest } from './manifest.js';

const liquid = new Liquid({ strictVariables: false, greedy: false });
const cache = new Map<string, Template[]>();
function expression(source: string, context: object): string {
  let parsed = cache.get(source);
  if (!parsed) {
    parsed = liquid.parse(source);
    cache.set(source, parsed);
  }
  return liquid.renderSync(parsed, context) as string;
}
export function createTypeMapper(manifest: TemplateSetManifest): {
  map(ref: TypeRef): string;
  nullable(expr: string): string;
} {
  const map = (ref: TypeRef): string => {
    switch (ref.kind) {
      case 'primitive':
        return (
          (ref.format ? manifest.typeMap?.[`${ref.name}:${ref.format}`] : undefined) ??
          manifest.typeMap?.[ref.name] ??
          ref.name
        );
      case 'named':
        return expression(manifest.typeExpressions?.named ?? '{{ name }}', {
          name: applyCase(ref.name, manifest.naming?.type ?? 'preserve'),
        });
      case 'array': {
        const items = map(ref.items);
        return manifest.typeExpressions?.array !== undefined
          ? expression(manifest.typeExpressions.array, { items })
          : `${items}[]`;
      }
      case 'map': {
        const values = map(ref.values);
        return manifest.typeExpressions?.map !== undefined
          ? expression(manifest.typeExpressions.map, { values })
          : `Record<string, ${values}>`;
      }
    }
  };
  return {
    map,
    nullable: (type) =>
      manifest.typeExpressions?.nullable !== undefined
        ? expression(manifest.typeExpressions.nullable, { type })
        : type,
  };
}
export function escapeIdentifier(manifest: TemplateSetManifest, name: string): string {
  return manifest.reservedWords?.includes(name)
    ? expression(manifest.escapeIdentifier ?? '_{{ name }}', { name })
    : name;
}
