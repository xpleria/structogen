import type { Diagnostic } from '@xpleria/structogen-common';
import type { CaseStyle } from '../naming/case.js';

export type OutputScope = 'object' | 'enum' | 'type' | 'schema' | 'once';
export interface OutputSpec {
  template: string;
  for: OutputScope;
  path: string;
  when?: string;
  options?: Record<string, unknown>;
}
export type NamingStyle = CaseStyle;
export interface TemplateSetManifest {
  name: string;
  displayName?: string;
  extends?: string | null;
  fileExtension?: string;
  newline?: 'lf' | 'crlf';
  options?: Record<string, unknown>;
  naming?: {
    type?: NamingStyle;
    property?: NamingStyle;
    enumMember?: NamingStyle;
    file?: NamingStyle;
  };
  reservedWords?: string[];
  escapeIdentifier?: string;
  typeMap?: Record<string, string>;
  typeExpressions?: { named?: string; array?: string; map?: string; nullable?: string };
  outputs?: OutputSpec[];
  outputsMode?: 'replace' | 'append';
}
const keys = new Set([
  'name',
  'displayName',
  'extends',
  'fileExtension',
  'newline',
  'options',
  'naming',
  'reservedWords',
  'escapeIdentifier',
  'typeMap',
  'typeExpressions',
  'outputs',
  'outputsMode',
]);
const object = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const styles = ['pascal', 'camel', 'snake', 'kebab', 'constant', 'preserve'];
export function parseManifest(
  text: string,
  source: string,
): { manifest?: Partial<TemplateSetManifest>; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const error = (message: string) =>
    diagnostics.push({ severity: 'error', code: 'SG3006', message, source });
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    error('Invalid manifest JSON');
    return { diagnostics };
  }
  if (!object(value)) {
    error('Manifest must be an object');
    return { diagnostics };
  }
  for (const [k, v] of Object.entries(value)) {
    if (!keys.has(k)) {
      diagnostics.push({
        severity: 'warning',
        code: 'SG3005',
        message: `Unknown manifest key ${k}`,
        source,
      });
      continue;
    }
    let valid = true;
    switch (k) {
      case 'name':
      case 'displayName':
      case 'fileExtension':
      case 'escapeIdentifier':
        valid = typeof v === 'string';
        break;
      case 'extends':
        valid = v === null || typeof v === 'string';
        break;
      case 'newline':
        valid = v === 'lf' || v === 'crlf';
        break;
      case 'outputsMode':
        valid = v === 'append' || v === 'replace';
        break;
      case 'options':
        valid = object(v);
        break;
      case 'reservedWords':
        valid = Array.isArray(v) && v.every((x) => typeof x === 'string');
        break;
      case 'typeMap':
        valid = object(v) && Object.values(v).every((x) => typeof x === 'string');
        break;
      case 'naming':
        valid =
          object(v) &&
          Object.entries(v).every(
            ([key, x]) =>
              ['type', 'property', 'enumMember', 'file'].includes(key) &&
              typeof x === 'string' &&
              styles.includes(x),
          );
        break;
      case 'typeExpressions':
        valid =
          object(v) &&
          Object.entries(v).every(
            ([key, x]) =>
              ['named', 'array', 'map', 'nullable'].includes(key) && typeof x === 'string',
          );
        break;
      case 'outputs':
        valid =
          Array.isArray(v) &&
          v.every(
            (x) =>
              object(x) &&
              typeof x.template === 'string' &&
              typeof x.path === 'string' &&
              typeof x.for === 'string' &&
              ['object', 'enum', 'type', 'schema', 'once'].includes(x.for) &&
              (x.when === undefined || typeof x.when === 'string') &&
              (x.options === undefined || object(x.options)),
          );
        break;
    }
    if (!valid) error(`Invalid manifest field ${k}`);
  }
  return diagnostics.some((d) => d.severity === 'error')
    ? { diagnostics }
    : { manifest: value as Partial<TemplateSetManifest>, diagnostics };
}
export function mergeManifests(
  base: Partial<TemplateSetManifest>,
  over: Partial<TemplateSetManifest>,
): Partial<TemplateSetManifest> {
  const result = { ...base, ...over };
  for (const key of ['options', 'naming', 'typeMap', 'typeExpressions'] as const) {
    if (base[key] !== undefined || over[key] !== undefined)
      Object.assign(result, { [key]: { ...base[key], ...over[key] } });
  }
  if (base.reservedWords || over.reservedWords)
    result.reservedWords = [
      ...new Set([...(base.reservedWords ?? []), ...(over.reservedWords ?? [])]),
    ];
  if (over.outputs && over.outputsMode === 'append') {
    const outputs = [...(base.outputs ?? [])];
    for (const item of over.outputs) {
      const i = outputs.findIndex((x) => x.template === item.template && x.for === item.for);
      if (i < 0) outputs.push(item);
      else outputs[i] = item;
    }
    result.outputs = outputs;
  }
  return result;
}
