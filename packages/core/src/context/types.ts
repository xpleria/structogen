import type { PropertyConstraints, TypeRef } from "@xpleria/structogen-common";

/** Render context shapes (design §6). Plain data only: no absolute paths, no timestamps. */

export interface EnumValueView {
  value: string | number;
  identifier: string;
  isString: boolean;
}

export interface PropertyView {
  /** JSON property name, verbatim. */
  name: string;
  /** Cased per naming.property, then escaped. */
  identifier: string;
  /** Full type expression including nullable wrapping. */
  type: string;
  /** Type expression without nullable wrapping. */
  baseType: string;
  typeRef: TypeRef;
  required: boolean;
  nullable: boolean;
  isArray: boolean;
  isMap: boolean;
  isNamed: boolean;
  description?: string;
  default?: unknown;
  /** Identifier of the matching referenced enum value, if any. */
  defaultEnumMember?: string;
  deprecated: boolean;
  format?: string;
  constraints?: PropertyConstraints;
}

export interface TypeNames {
  /** Per manifest naming.type. */
  type: string;
  /** Per manifest naming.file. */
  file: string;
  pascal: string;
  camel: string;
  snake: string;
  kebab: string;
  constant: string;
}

export interface TypeView {
  name: string;
  kind: "object" | "enum";
  description?: string;
  isRoot: boolean;
  /** Project-relative '/' path of the schema file. */
  source: string;
  pointer: string;
  names: TypeNames;
  properties: PropertyView[];
  values: EnumValueView[];
  /** Cased names of other named types referenced by the properties (deduped, sorted). */
  imports: string[];
  references: Array<{ name: string; file: string; kind: "object" | "enum" }>;
}

export interface RenderContext {
  structogen: { version: string };
  set: { name: string; displayName: string; fileExtension: string };
  options: Record<string, unknown>;
  target: { name: string; outputDir: string };
  schema: { source: string; rootType: string };
  type: TypeView | undefined;
  types: TypeView[];
  header: string;
}
