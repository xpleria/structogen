/**
 * Structogen schema model: the normalized form of JSON Schema documents that
 * template sets render. Templates never see raw JSON Schema.
 * Contract: agent-docs/02-forge/10-template-driven-generation/10-template-system-design.md §3
 */

export type PrimitiveName = "string" | "integer" | "number" | "boolean" | "any";

export type TypeRef =
  | { kind: "primitive"; name: PrimitiveName; format?: string }
  | { kind: "named"; name: string }
  | { kind: "array"; items: TypeRef }
  | { kind: "map"; values: TypeRef };

export interface PropertyConstraints {
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minItems?: number;
  maxItems?: number;
}

export interface PropertyDefinition {
  /** JSON property name, verbatim. */
  name: string;
  type: TypeRef;
  /** Listed in the parent's `required`. */
  required: boolean;
  /** The type admits `null`. */
  nullable: boolean;
  description?: string;
  default?: unknown;
  deprecated?: boolean;
  constraints?: PropertyConstraints;
}

export interface TypeDefinition {
  /** Raw type name: $defs key, title, or synthesized Parent+Prop name. */
  name: string;
  kind: "object" | "enum";
  description?: string;
  /** Empty for enums. */
  properties: PropertyDefinition[];
  /** Enums only. */
  enumValues?: Array<string | number>;
  enumBase?: "string" | "integer" | "number";
  /** Schema file path as given to the parser. */
  source: string;
  /** JSON pointer inside the source file; '' for the document root. */
  pointer: string;
  /** True for the document's root type. */
  isRoot: boolean;
}

export type DiagnosticSeverity = "error" | "warning" | "info";

export interface Diagnostic {
  severity: DiagnosticSeverity;
  /** Stable code, e.g. SG1002. */
  code: string;
  message: string;
  /** File the diagnostic refers to. */
  source?: string;
  /** JSON pointer, or template name for template diagnostics. */
  pointer?: string;
  line?: number;
  column?: number;
}

export interface SchemaModel {
  /** Stable order: document order, roots first per file. */
  types: TypeDefinition[];
  diagnostics: Diagnostic[];
}

/**
 * Output of a render: one file to be written.
 */
export interface GeneratedFile {
  /** Path relative to the engine base dir (target outputDir joined with the rendered output path). */
  path: string;
  content: string;
  /** Target name that produced it. */
  target?: string;
  /** Template set and template that produced it. */
  templateSet?: string;
  template?: string;
  /** Legacy field kept for compatibility. */
  language?: string;
  generator?: string;
}

/** @deprecated Use SchemaModel / TypeDefinition. Kept until the plugin interface is replaced. */
export interface ParsedSchema {
  id: string;
  rootTypeName: string;
  properties: ParsedProperty[];
  kind: "object" | "enum" | "array" | "primitive";
  raw?: unknown;
}

/** @deprecated Use PropertyDefinition. */
export interface ParsedProperty {
  name: string;
  type: string;
  isRequired: boolean;
  isArray: boolean;
  description?: string;
}
