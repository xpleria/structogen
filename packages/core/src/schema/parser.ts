import path from 'node:path';
import type {
  Diagnostic,
  PropertyConstraints,
  PropertyDefinition,
  SchemaModel,
  TypeDefinition,
  TypeRef,
  PrimitiveName,
} from '@xpleria/structogen-common';
import type { FileSystem } from '@xpleria/structogen-utils';
import { pascalCase } from '../naming/case.js';

export interface SchemaParserOptions {
  fileSystem: FileSystem;
}
export const SCHEMA_DIAGNOSTIC_CODES: Record<string, string> = {
  SG1001: 'Unreadable file or invalid JSON',
  SG1002: 'Unresolvable reference',
  SG1003: 'Root is not an object or enum',
  SG1004: 'Circular allOf',
  SG2001: 'Unsupported union',
  SG2002: 'Type name collision',
  SG2003: 'Ignored keyword',
  SG2004: 'Unsupported enum values',
  SG2005: 'Enum member identifier collision',
  SG2006: 'Property identifier collision',
};
type Obj = Record<string, unknown>;
type Doc = {
  source: string;
  key: string;
  json: unknown;
  types: TypeDefinition[];
  refs: Doc[];
  processed: boolean;
};
type Loc = { doc: Doc; ptr: string; value: unknown };
const obj = (x: unknown): Obj =>
  x !== null && typeof x === 'object' && !Array.isArray(x) ? (x as Obj) : {};
const isObj = (x: unknown): x is Obj => x !== null && typeof x === 'object' && !Array.isArray(x);
const esc = (s: string) => s.replace(/~/g, '~0').replace(/\//g, '~1');
const child = (l: Loc, key: string): Loc => ({
  doc: l.doc,
  ptr: `${l.ptr}/${esc(key)}`,
  value: obj(l.value)[key],
});
const any = (): TypeRef => ({ kind: 'primitive', name: 'any' });
const ignored = [
  'patternProperties',
  'if',
  'then',
  'else',
  'not',
  'dependentSchemas',
  'dependentRequired',
  'propertyNames',
  'unevaluatedProperties',
  'contains',
];

/** JSON pointers in the model use RFC 6901 form without the leading '#'. */
export class JsonSchemaParser {
  constructor(private readonly options: SchemaParserOptions) {}
  async parseFiles(paths: string[]): Promise<SchemaModel> {
    return new Run(this.options.fileSystem).files(paths);
  }
  async parseDocument(source: string, json: unknown): Promise<SchemaModel> {
    return new Run(this.options.fileSystem).document(source, json);
  }
}

class Run {
  private readonly diagnostics: Diagnostic[] = [];
  private readonly docs = new Map<string, Doc | null>();
  private readonly names = new Set<string>();
  private readonly requestedNames = new Map<TypeDefinition, string>();
  private readonly types = new Map<string, TypeDefinition>();
  private readonly pending: Array<{ ref: { kind: 'named'; name: string }; loc: Loc }> = [];
  private readonly inspected = new Set<string>();
  constructor(private readonly fs: FileSystem) {}
  private id(l: Loc): string {
    return `${l.doc.key}#${l.ptr}`;
  }
  private diag(code: string, severity: Diagnostic['severity'], message: string, l: Loc): void {
    if (
      !this.diagnostics.some(
        (d) =>
          d.code === code &&
          d.message === message &&
          d.source === l.doc.source &&
          d.pointer === l.ptr,
      )
    )
      this.diagnostics.push({ code, severity, message, source: l.doc.source, pointer: l.ptr });
  }
  private async load(source: string, isInput: boolean): Promise<Doc | null> {
    const key = path.resolve(source);
    if (this.docs.has(key)) return this.docs.get(key)!;
    let text: string;
    try {
      text = await this.fs.readFile(source);
    } catch (e) {
      this.docs.set(key, null);
      if (isInput)
        this.diagnostics.push({
          severity: 'error',
          code: 'SG1001',
          message: `Cannot read schema: ${String(e)}`,
          source,
          pointer: '',
        });
      return null;
    }
    try {
      const json: unknown = JSON.parse(text);
      const doc: Doc = { source, key, json, types: [], refs: [], processed: false };
      this.docs.set(key, doc);
      return doc;
    } catch (e) {
      this.docs.set(key, null);
      this.diagnostics.push({
        severity: 'error',
        code: 'SG1001',
        message: `Cannot parse schema: ${String(e)}`,
        source,
        pointer: '',
      });
      return null;
    }
  }
  async files(paths: string[]): Promise<SchemaModel> {
    // Register the spelling of explicit inputs before resolving references to them.
    const inputs: Doc[] = [];
    for (const p of paths) {
      const d = await this.load(p, true);
      if (d && !inputs.includes(d)) inputs.push(d);
    }
    for (const d of inputs) await this.process(d);
    return this.finish(inputs);
  }
  async document(source: string, json: unknown): Promise<SchemaModel> {
    const doc: Doc = {
      source,
      key: path.resolve(source),
      json,
      types: [],
      refs: [],
      processed: false,
    };
    this.docs.set(doc.key, doc);
    await this.process(doc);
    return this.finish([doc]);
  }
  private async process(doc: Doc): Promise<void> {
    if (doc.processed) return;
    doc.processed = true;
    const root: Loc = { doc, ptr: '', value: doc.json };
    this.inspectSubtree(root);
    const rootName =
      typeof obj(doc.json).title === 'string'
        ? pascalCase(obj(doc.json).title as string)
        : pascalCase(path.basename(doc.source).split('.')[0]);
    if (await this.namedKind(root)) await this.define(root, rootName, true);
    else {
      this.inspect(root);
      // A definitions-only document ({ $defs: {...} } with no type/properties) is a normal
      // shared-types file: report it as info, not as a warning.
      const r = obj(doc.json);
      const definitionsOnly =
        (isObj(r.$defs) || isObj(r.definitions)) &&
        r.type === undefined &&
        r.properties === undefined &&
        r.items === undefined &&
        r.enum === undefined &&
        r.$ref === undefined;
      this.diag(
        'SG1003',
        definitionsOnly ? 'info' : 'warning',
        definitionsOnly ? 'Root only holds definitions; no root type generated' : 'Root is not an object or enum',
        root,
      );
    }
    for (const [section, entries] of Object.entries(obj(doc.json))) {
      if ((section !== '$defs' && section !== 'definitions') || !isObj(entries)) continue;
      for (const [key, value] of Object.entries(entries)) {
        const l: Loc = { doc, ptr: `/${esc(section)}/${esc(key)}`, value };
        if (await this.namedKind(l)) await this.define(l, key, false);
        else this.inspect(l);
      }
    }
    for (const ref of doc.refs) await this.process(ref);
  }
  private finish(inputs: Doc[]): SchemaModel {
    for (const p of this.pending) p.ref.name = this.types.get(this.id(p.loc))?.name ?? '';
    const ordered: TypeDefinition[] = [];
    const seen = new Set<Doc>();
    const visit = (d: Doc): void => {
      if (seen.has(d)) return;
      seen.add(d);
      const order = new Map<string, number>();
      const index = (value: unknown, ptr: string): void => {
        order.set(ptr, order.size);
        if (typeof value !== 'object' || value === null) return;
        const entries = Object.entries(value);
        const rank = (key: string): number =>
          key === '$defs' || key === 'definitions' ? 2 : key === 'properties' ? 1 : 0;
        if (!/(?:^|\/)(?:properties|patternProperties|dependentSchemas|\$defs|definitions)$/.test(ptr))
          entries.sort(([a], [b]) => rank(a) - rank(b));
        for (const [key, nested] of entries) index(nested, `${ptr}/${esc(key)}`);
      };
      index(d.json, '');
      ordered.push(...d.types.slice().sort((a, b) => (order.get(a.pointer) ?? Infinity) - (order.get(b.pointer) ?? Infinity)));
      for (const r of d.refs) visit(r);
    };
    for (const d of inputs) visit(d);
    // Allocate final names in output order, not in cross-file reference traversal order.
    const allocated = new Set<string>();
    const renamed = new Map<string, string>();
    for (let i = this.diagnostics.length - 1; i >= 0; i--)
      if (this.diagnostics[i].code === 'SG2002') this.diagnostics.splice(i, 1);
    for (const type of ordered) {
      const requested = this.requestedNames.get(type)!;
      let name = requested;
      let suffix = 2;
      while (allocated.has(name)) name = `${requested}${suffix++}`;
      allocated.add(name);
      renamed.set(type.name, name);
      type.name = name;
      if (name !== requested) this.diagnostics.push({ code: 'SG2002', severity: 'warning', message: `Type name ${requested} collides; renamed to ${name}`, source: type.source, pointer: type.pointer });
    }
    const rewrite = (ref: TypeRef): void => {
      if (ref.kind === 'named') ref.name = renamed.get(ref.name) ?? ref.name;
      else if (ref.kind === 'array') rewrite(ref.items);
      else if (ref.kind === 'map') rewrite(ref.values);
    };
    for (const type of ordered) for (const property of type.properties) rewrite(property.type);
    return { types: ordered, diagnostics: this.diagnostics };
  }
  // Walk only schema-bearing keywords, never instance data such as default or enum.
  private inspectSubtree(l: Loc): void {
    if (!isObj(l.value)) return;
    const s = l.value;
    for (const key of ignored)
      if (key in s) this.diag('SG2003', 'info', `Ignored keyword ${key}`, child(l, key));
    const singles = ['items', 'additionalProperties', 'if', 'then', 'else', 'not', 'propertyNames', 'unevaluatedProperties', 'contains'];
    const maps = ['properties', 'patternProperties', 'dependentSchemas', '$defs', 'definitions'];
    const arrays = ['allOf', 'oneOf', 'anyOf', 'prefixItems'];
    for (const key of singles) if (isObj(s[key])) this.inspectSubtree(child(l, key));
    for (const key of maps) if (isObj(s[key]))
      for (const [name, value] of Object.entries(s[key] as Obj))
        this.inspectSubtree({ doc: l.doc, ptr: `${l.ptr}/${esc(key)}/${esc(name)}`, value });
    for (const key of arrays) if (Array.isArray(s[key]))
      (s[key] as unknown[]).forEach((value, i) => this.inspectSubtree({ doc: l.doc, ptr: `${l.ptr}/${key}/${i}`, value }));
  }
  private inspect(l: Loc): void {
    const id = this.id(l);
    if (this.inspected.has(id)) return;
    this.inspected.add(id);
    const s = obj(l.value);
    if (Array.isArray(s.enum) && !this.enumInfo(l))
      this.diag('SG2004', 'warning', 'Unsupported mixed enum', l);
    for (const key of ignored)
      if (key in s) this.diag('SG2003', 'info', `Ignored keyword ${key}`, child(l, key));
  }
  private enumInfo(
    l: Loc,
  ): { values: Array<string | number>; base: 'string' | 'integer' | 'number' } | undefined {
    const e = obj(l.value).enum;
    if (!Array.isArray(e)) return undefined;
    const values: unknown[] = e.filter((v) => v !== null);
    if (values.length && values.every((v) => typeof v === 'string'))
      return { values: values as string[], base: 'string' };
    if (values.length && values.every((v) => typeof v === 'number' && Number.isFinite(v)))
      return {
        values: values as number[],
        base: values.every(Number.isInteger) ? 'integer' : 'number',
      };
    return undefined;
  }
  private async namedKind(l: Loc): Promise<'object' | 'enum' | undefined> {
    const s = obj(l.value);
    if (Array.isArray(s.enum)) return this.enumInfo(l) ? 'enum' : undefined;
    if (l.ptr !== '' && !isObj(s.properties) && isObj(s.additionalProperties)) return undefined;
    if (s.type === 'object' || isObj(s.properties)) return 'object';
    if (Array.isArray(s.allOf)) {
      const merged = await this.merge(l, new Set());
      if (merged.object) return 'object';
    }
    return undefined;
  }
  private async define(
    l: Loc,
    requested: string,
    root: boolean,
  ): Promise<TypeDefinition | undefined> {
    const id = this.id(l);
    const existing = this.types.get(id);
    if (existing) return existing;
    const kind = await this.namedKind(l);
    if (!kind) return undefined;
    let name = requested;
    let n = 2;
    while (this.names.has(name)) name = `${requested}${n++}`;
    if (name !== requested)
      this.diag('SG2002', 'warning', `Type name ${requested} collides; renamed to ${name}`, l);
    this.names.add(name);
    const s = obj(l.value);
    const type: TypeDefinition = {
      name,
      kind,
      properties: [],
      source: l.doc.source,
      pointer: l.ptr,
      isRoot: root,
    };
    if (typeof s.description === 'string') type.description = s.description;
    this.types.set(id, type);
    this.requestedNames.set(type, requested);
    l.doc.types.push(type);
    this.inspect(l);
    if (kind === 'enum') {
      const info = this.enumInfo(l)!;
      type.enumValues = info.values;
      type.enumBase = info.base;
      return type;
    }
    const merged = await this.merge(l, new Set());
    for (const [name, prop] of merged.properties)
      type.properties.push(await this.property(prop, name, type.name, merged.required.has(name)));
    return type;
  }
  private async resolve(l: Loc, ref: string): Promise<Loc | undefined> {
    const hash = ref.indexOf('#');
    const file = hash < 0 ? ref : ref.slice(0, hash);
    let fragment = hash < 0 ? '' : ref.slice(hash + 1);
    let doc = l.doc;
    if (file) {
      let decoded: string;
      try {
        decoded = decodeURIComponent(file);
      } catch {
        this.diag('SG1002', 'error', `Invalid reference ${ref}`, l);
        return;
      }
      const target = path.resolve(path.dirname(l.doc.key), decoded);
      const loaded = await this.load(target, false);
      if (!loaded) {
        this.diag('SG1002', 'error', `Cannot resolve reference ${ref}`, l);
        return;
      }
      doc = loaded;
      if (doc !== l.doc && !l.doc.refs.includes(doc)) l.doc.refs.push(doc);
    }
    try {
      fragment = decodeURIComponent(fragment);
    } catch {
      this.diag('SG1002', 'error', `Invalid reference ${ref}`, l);
      return;
    }
    let value = doc.json;
    let ptr = '';
    if (fragment && !fragment.startsWith('/')) {
      this.diag('SG1002', 'error', `Cannot resolve reference ${ref}`, l);
      return;
    }
    for (const raw of fragment ? fragment.slice(1).split('/') : []) {
      const key = raw.replace(/~1/g, '/').replace(/~0/g, '~');
      if (
        typeof value !== 'object' ||
        value === null ||
        !Object.prototype.hasOwnProperty.call(value, key)
      ) {
        this.diag('SG1002', 'error', `Cannot resolve reference ${ref}`, l);
        return;
      }
      value = (value as Record<string, unknown>)[key];
      ptr += `/${esc(key)}`;
    }
    return { doc, ptr, value };
  }
  private async merge(
    l: Loc,
    stack: Set<string>,
  ): Promise<{ properties: Map<string, Loc>; required: Set<string>; object: boolean }> {
    const result = {
      properties: new Map<string, Loc>(),
      required: new Set<string>(),
      object: false,
    };
    const id = this.id(l);
    if (stack.has(id)) {
      this.diag('SG1004', 'error', 'Circular allOf', l);
      return result;
    }
    const next = new Set(stack);
    next.add(id);
    const s = obj(l.value);
    this.inspect(l);
    if (typeof s.$ref === 'string') {
      const target = await this.resolve(l, s.$ref);
      if (target) {
        const m = await this.merge(target, next);
        for (const p of m.properties) result.properties.set(...p);
        for (const r of m.required) result.required.add(r);
        result.object ||= m.object;
      }
      return result;
    }
    if (Array.isArray(s.allOf))
      for (let i = 0; i < s.allOf.length; i++) {
        const m = await this.merge(
          { doc: l.doc, ptr: `${l.ptr}/allOf/${i}`, value: s.allOf[i] },
          next,
        );
        for (const p of m.properties) result.properties.set(...p);
        for (const r of m.required) result.required.add(r);
        result.object ||= m.object;
      }
    if (s.type === 'object' || isObj(s.properties)) result.object = true;
    if (Array.isArray(s.required))
      for (const r of s.required) if (typeof r === 'string') result.required.add(r);
    if (isObj(s.properties)) {
      for (const [key, value] of Object.entries(s.properties))
        result.properties.set(key, { doc: l.doc, ptr: `${l.ptr}/properties/${esc(key)}`, value });
      if (isObj(s.additionalProperties))
        this.diag(
          'SG2003',
          'info',
          'Ignored additionalProperties alongside properties',
          child(l, 'additionalProperties'),
        );
    }
    return result;
  }
  private async property(
    l: Loc,
    name: string,
    parent: string,
    required: boolean,
  ): Promise<PropertyDefinition> {
    const s = obj(l.value);
    const mapped = await this.map(l, `${pascalCase(parent)}${pascalCase(name)}`, new Set());
    const p: PropertyDefinition = { name, type: mapped.type, required, nullable: mapped.nullable };
    if (typeof s.description === 'string') p.description = s.description;
    if ('default' in s) p.default = s.default;
    if (typeof s.deprecated === 'boolean') p.deprecated = s.deprecated;
    if (!('$ref' in s)) {
      const constraints: PropertyConstraints = {};
      for (const key of [
        'minimum',
        'maximum',
        'exclusiveMinimum',
        'exclusiveMaximum',
        'minLength',
        'maxLength',
        'minItems',
        'maxItems',
      ] as const)
        if (typeof s[key] === 'number') constraints[key] = s[key] as number;
      if (typeof s.pattern === 'string') constraints.pattern = s.pattern;
      if (Object.keys(constraints).length) p.constraints = constraints;
    }
    return p;
  }
  private pointerName(l: Loc): string {
    const parts = l.ptr.slice(1).split('/').map(p => p.replace(/~1/g, '/').replace(/~0/g, '~'));
    if (parts[parts.length - 2] !== 'properties') return pascalCase(parts[parts.length - 1]);
    let name = typeof obj(l.doc.json).title === 'string'
      ? pascalCase(obj(l.doc.json).title as string)
      : pascalCase(path.basename(l.doc.source).split('.')[0]);
    let i = 0;
    if (parts[0] === '$defs' || parts[0] === 'definitions') { name = parts[1]; i = 2; }
    for (; i < parts.length; i++) {
      if (parts[i] === 'properties' && i + 1 < parts.length) name = `${pascalCase(name)}${pascalCase(parts[++i])}`;
      else if (parts[i] === 'items') name += 'Item';
      else if (parts[i] === 'additionalProperties') name += 'Value';
    }
    return name;
  }
  private async map(
    l: Loc,
    name: string,
    stack: Set<string>,
  ): Promise<{ type: TypeRef; nullable: boolean }> {
    const s = obj(l.value);
    this.inspect(l);
    let nullable = s.nullable === true;
    const done = (type: TypeRef, n = nullable) => ({ type, nullable: n });
    if (typeof s.$ref === 'string') {
      const target = await this.resolve(l, s.$ref);
      if (!target) return done(any());
      const id = this.id(target);
      if (await this.namedKind(target)) {
        const existing = this.types.get(id);
        const ref: { kind: 'named'; name: string } = { kind: 'named', name: existing?.name ?? '' };
        if (!existing) {
          const isStandard =
            target.ptr === '' || /^\/(?:\$defs|definitions)\/[^/]+$/.test(target.ptr);
          if (isStandard) this.pending.push({ ref, loc: target });
          else {
            const def = await this.define(target, this.pointerName(target), false);
            ref.name = def?.name ?? '';
          }
        }
        return done(
          ref,
          nullable ||
            (Array.isArray(obj(target.value).enum) &&
              (obj(target.value).enum as unknown[]).includes(null)),
        );
      }
      if (stack.has(id)) {
        this.diag('SG1002', 'error', 'Circular alias reference', l);
        return done(any());
      }
      const next = new Set(stack);
      next.add(id);
      const mapped = await this.map(target, name, next);
      return done(mapped.type, nullable || mapped.nullable);
    }
    for (const union of ['oneOf', 'anyOf'] as const)
      if (Array.isArray(s[union])) {
        const entries = s[union] as unknown[];
        const nonnull = entries.map((v, i) => ({ v, i })).filter((x) => obj(x.v).type !== 'null');
        if (entries.length === 2 && nonnull.length === 1) {
          const x = nonnull[0];
          const m = await this.map(
            { doc: l.doc, ptr: `${l.ptr}/${union}/${x.i}`, value: x.v },
            name,
            stack,
          );
          return done(m.type, true);
        }
        this.diag('SG2001', 'warning', `Unsupported ${union}`, l);
        return done(any());
      }
    if (Array.isArray(s.type)) {
      const types = s.type.filter((t) => t !== 'null');
      nullable ||= types.length !== s.type.length;
      if (types.length !== 1 || typeof types[0] !== 'string') {
        this.diag('SG2001', 'warning', 'Unsupported type union', l);
        return done(any());
      }
      return this.map({ ...l, value: { ...s, type: types[0], nullable } }, name, stack);
    }
    if (Array.isArray(s.enum)) {
      nullable ||= s.enum.includes(null);
      if (!this.enumInfo(l)) {
        this.diag('SG2004', 'warning', 'Unsupported mixed enum', l);
        return done(any());
      }
      const def = await this.define(l, name, false);
      return done({ kind: 'named', name: def!.name });
    }
    if ('const' in s) {
      const v = s.const;
      if (v === null) return done(any(), true);
      const t = typeof v;
      if (t === 'string' || t === 'boolean') return done({ kind: 'primitive', name: t });
      if (t === 'number')
        return done({ kind: 'primitive', name: Number.isInteger(v) ? 'integer' : 'number' });
      return done(any());
    }
    if (s.type === 'array') {
      const m =
        'items' in s ? await this.map(child(l, 'items'), `${name}Item`, stack) : { type: any() };
      return done({ kind: 'array', items: m.type });
    }
    if (!isObj(s.properties) && isObj(s.additionalProperties)) {
      const m = await this.map(child(l, 'additionalProperties'), `${name}Value`, stack);
      return done({ kind: 'map', values: m.type });
    }
    if (await this.namedKind(l)) {
      const def = await this.define(l, name, false);
      return done({ kind: 'named', name: def!.name });
    }
    if (
      s.type === 'string' ||
      s.type === 'integer' ||
      s.type === 'number' ||
      s.type === 'boolean'
    ) {
      const type: TypeRef = { kind: 'primitive', name: s.type as PrimitiveName };
      if (typeof s.format === 'string') type.format = s.format;
      return done(type);
    }
    return done(any(), nullable || s.type === 'null');
  }
}
