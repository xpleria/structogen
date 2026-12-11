import type { Diagnostic, PropertyDefinition, TypeDefinition, TypeRef } from "@xpleria/structogen-common";
import {
  applyCase,
  camelCase,
  constantCase,
  kebabCase,
  pascalCase,
  snakeCase,
  splitWords,
} from "../naming/case.js";
import type { TemplateSetManifest } from "../templates/manifest.js";
import { createTypeMapper, escapeIdentifier } from "../templates/type-mapper.js";
import type {
  EnumValueView,
  PropertyView,
  RenderContext,
  TypeNames,
  TypeView,
} from "./types.js";

export interface ViewOptions {
  manifest: TemplateSetManifest;
  /** Treat non-required properties as nullable (option `optionalAsNullable`). */
  optionalAsNullable?: boolean;
  /** Maps TypeDefinition.source to the project-relative '/' path exposed to templates. */
  relativeSource?: (source: string) => string;
  diagnostics?: Diagnostic[];
}

/** Names of all named types referenced by a TypeRef, including inside arrays/maps. */
export function collectNamedRefs(ref: TypeRef, into: string[] = []): string[] {
  switch (ref.kind) {
    case "named":
      into.push(ref.name);
      break;
    case "array":
      collectNamedRefs(ref.items, into);
      break;
    case "map":
      collectNamedRefs(ref.values, into);
      break;
    default:
      break;
  }
  return into;
}

export function typeNames(name: string, manifest: TemplateSetManifest): TypeNames {
  return {
    type: applyCase(name, manifest.naming?.type ?? "preserve"),
    file: applyCase(name, manifest.naming?.file ?? "preserve"),
    pascal: pascalCase(name),
    camel: camelCase(name),
    snake: snakeCase(name),
    kebab: kebabCase(name),
    constant: constantCase(name),
  };
}

/**
 * Enum member identifier: member naming applied to String(value). A value that has no
 * words ('' -> Empty) or starts with a digit (1 -> Value1) gets a 'Value' prefix before
 * casing. The result is escaped like any identifier.
 */
export function enumIdentifier(value: string | number, manifest: TemplateSetManifest): string {
  const text = String(value);
  const words = splitWords(text);
  let source = text;
  if (words.length === 0) source = text === "" ? "Empty" : "Value";
  else if (/^[0-9]/.test(words[0])) source = /^[0-9]/.test(text) ? `Value${text}` : `Value ${text}`;
  const cased = applyCase(source, manifest.naming?.enumMember ?? "preserve");
  return escapeIdentifier(manifest, cased);
}

function uniqueIdentifier(base: string, used: Set<string>): string {
  let value = base;
  let suffix = 2;
  while (used.has(value)) value = `${base}${suffix++}`;
  used.add(value);
  return value;
}

export function buildEnumValueViews(def: TypeDefinition, manifest: TemplateSetManifest): EnumValueView[] {
  const used = new Set<string>();
  return (def.enumValues ?? []).map((value) => ({
    value,
    identifier: uniqueIdentifier(enumIdentifier(value, manifest), used),
    isString: typeof value === "string",
  }));
}

export function buildPropertyView(prop: PropertyDefinition, options: ViewOptions): PropertyView {
  const { manifest } = options;
  const mapper = createTypeMapper(manifest);
  const baseType = mapper.map(prop.type);
  const wrap = prop.nullable || (options.optionalAsNullable === true && !prop.required);
  const view: PropertyView = {
    name: prop.name,
    identifier: escapeIdentifier(manifest, applyCase(prop.name, manifest.naming?.property ?? "preserve")),
    type: wrap ? mapper.nullable(baseType) : baseType,
    baseType,
    typeRef: prop.type,
    required: prop.required,
    nullable: prop.nullable,
    isArray: prop.type.kind === "array",
    isMap: prop.type.kind === "map",
    isNamed: prop.type.kind === "named",
    deprecated: prop.deprecated === true,
  };
  if (prop.description !== undefined) view.description = prop.description;
  if (prop.default !== undefined) view.default = prop.default;
  if (prop.type.kind === "primitive" && prop.type.format !== undefined) view.format = prop.type.format;
  if (prop.constraints !== undefined) view.constraints = prop.constraints;
  return view;
}

export function buildTypeView(def: TypeDefinition, options: ViewOptions): TypeView {
  const { manifest } = options;
  const refs: string[] = [];
  for (const p of def.properties) collectNamedRefs(p.type, refs);
  const typeStyle = manifest.naming?.type ?? "preserve";
  const imports = [
    ...new Set(refs.filter((n) => n !== def.name).map((n) => applyCase(n, typeStyle))),
  ].sort(compare);
  const used = new Set<string>();
  const properties = def.properties.map((p) => {
    const view = buildPropertyView(p, options);
    const base = view.identifier;
    view.identifier = uniqueIdentifier(base, used);
    if (view.identifier !== base) options.diagnostics?.push({ severity: "warning", code: "SG2006", message: `property identifier collision: '${base}' renamed to '${view.identifier}'`, source: def.source, pointer: def.pointer });
    return view;
  });
  const values = def.kind === "enum" ? buildEnumValueViews(def, manifest) : [];
  for (const value of values) {
    const base = enumIdentifier(value.value, manifest);
    if (base !== value.identifier) options.diagnostics?.push({ severity: "warning", code: "SG2005", message: `enum member identifier collision: '${base}' renamed to '${value.identifier}'`, source: def.source, pointer: def.pointer });
  }
  const view: TypeView = {
    name: def.name,
    kind: def.kind,
    isRoot: def.isRoot,
    source: options.relativeSource ? options.relativeSource(def.source) : def.source,
    pointer: def.pointer,
    names: typeNames(def.name, manifest),
    properties,
    values,
    imports,
    references: [],
  };
  if (def.description !== undefined) view.description = def.description;
  return view;
}

export function buildTypeViews(defs: TypeDefinition[], options: ViewOptions): TypeView[] {
  const views = defs.map((d) => buildTypeView(d, options));
  const byName = new Map(views.map((view) => [view.name, view]));
  for (const view of views) {
    view.references = view.imports.flatMap((name) => {
      const target = views.find((v) => v.names.type === name);
      return target ? [{ name, file: target.names.file, kind: target.kind }] : [];
    });
    for (const prop of view.properties) {
      if (prop.typeRef.kind !== "named" || prop.default === undefined) continue;
      const target = byName.get(prop.typeRef.name);
      if (target?.kind !== "enum") continue;
      const member = target.values.find((v) => v.value === prop.default);
      if (member) prop.defaultEnumMember = member.identifier;
    }
  }
  return views;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export interface RenderContextInput {
  version: string;
  manifest: TemplateSetManifest;
  options: Record<string, unknown>;
  target: { name: string; outputDir: string };
  schema: { source: string; rootType: string };
  type?: TypeView;
  types: TypeView[];
  header?: string;
}

export function buildRenderContext(input: RenderContextInput): RenderContext {
  const { manifest } = input;
  return {
    structogen: { version: input.version },
    set: {
      name: manifest.name,
      displayName: manifest.displayName ?? manifest.name,
      fileExtension: manifest.fileExtension ?? "",
    },
    options: input.options,
    target: input.target,
    schema: input.schema,
    type: input.type,
    types: input.types,
    header: input.header ?? "",
  };
}
