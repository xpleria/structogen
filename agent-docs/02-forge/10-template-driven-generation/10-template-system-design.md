# Template system design

- **Scope:** The binding contracts for template-driven code generation: schema model, template sets, template language, layered resolution, render context, engine pipeline, plugins, project file and CLI surface.
- **Keywords:** template set, LiquidJS, manifest, layered resolution, eject, schema model, TypeRef, render context, filters, structogen.json, plugin
- **Status:** forge: active
- **Updated:** 2026-12-11
- **Sources:** owner brief (Discord message 1580748195875790880); `packages/` at `4a9f607`; defaulted choices in [30-defaulted-decisions.md](30-defaulted-decisions.md)

## 1. Principle

Every generated file comes from a **template file** written in one **template language**
(Liquid, rendered with LiquidJS). A target language is not TypeScript code that concatenates
strings; it is a **template set**: a folder holding a manifest (`template-set.json`) and
`.liquid` files. Structogen ships one built-in template set per language. Consumers can

1. **edit** a built-in: eject it (or single files of it) into their project and change it;
2. **override** single files (e.g. only the `header` partial) without copying the rest;
3. **extend** a built-in (`"extends": "csharp"`) and add outputs, filters or type mappings;
4. **bring their own** set for a language Structogen does not know, with no code.

Code (plugins) is needed only for things a template cannot express (custom filters).

## 2. Package responsibilities

| Package | Owns |
| --- | --- |
| `@xpleria/structogen-common` | Pure types shared by every layer (schema model, diagnostics, project config, generate options/results). No runtime deps. |
| `@xpleria/structogen-utils` | `FileSystem` interface, path helpers, `Logger`, platform. |
| `@xpleria/structogen-core` | Schema parser, naming/case helpers, template engine (LiquidJS), template-set loader/resolver, project loader, plugin registry/loader, `StructogenEngine`. Node-only, all IO through `FileSystem`. |
| `structogen-generator-*` (6) | Built-in plugins. Each ships `templates/<set>/template-set.json` + `.liquid` files and an `index.ts` that exports a `StructogenPlugin` pointing at that folder. |
| `@xpleria/structogen-cli` | Commands; `NodeFileSystem`; registers the built-in plugins; plugin discovery in `node_modules`. |
| `@xpleria/structogen-desktop` / `-frontend` | Electron main runs the engine; the Angular UI previews, edits templates and generates through IPC. |

## 3. Schema model (in `common`)

The parser turns JSON Schema documents into a flat list of named types. Templates never
see raw JSON Schema.

```ts
export type PrimitiveName = 'string' | 'integer' | 'number' | 'boolean' | 'any';

export type TypeRef =
  | { kind: 'primitive'; name: PrimitiveName; format?: string }   // format: date-time, uuid, int64, ...
  | { kind: 'named'; name: string }                               // a TypeDefinition.name
  | { kind: 'array'; items: TypeRef }
  | { kind: 'map'; values: TypeRef };                             // additionalProperties schema

export interface PropertyDefinition {
  name: string;                 // JSON property name, verbatim
  type: TypeRef;
  required: boolean;            // listed in `required`
  nullable: boolean;            // type includes "null" (or nullable: true)
  description?: string;
  default?: unknown;
  deprecated?: boolean;
  constraints?: {
    minimum?: number; maximum?: number; exclusiveMinimum?: number; exclusiveMaximum?: number;
    minLength?: number; maxLength?: number; pattern?: string; minItems?: number; maxItems?: number;
  };
}

export interface TypeDefinition {
  name: string;                 // raw name: $defs key, title, or synthesized Parent+Prop
  kind: 'object' | 'enum';
  description?: string;
  properties: PropertyDefinition[];          // [] for enums
  enumValues?: Array<string | number>;       // enums only
  enumBase?: 'string' | 'integer' | 'number';
  source: string;               // schema file path (as given to the parser)
  pointer: string;              // JSON pointer inside that file, '' for the root
  isRoot: boolean;              // the document's root type
}

export interface SchemaModel {
  types: TypeDefinition[];      // stable order: document order, roots first per file
  diagnostics: Diagnostic[];
}

export interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;                 // e.g. SG1001
  message: string;
  source?: string;              // file
  pointer?: string;             // JSON pointer or template name
}
```

**Supported JSON Schema subset** (drafts 07, 2019-09, 2020-12): `type` (string or array,
`"null"` member → `nullable`), `properties`, `required`, `enum`, `const` (single-value enum on a
property is kept as its primitive), `items`, `additionalProperties` (schema → `map`), `$ref` to
`#/$defs/*`, `#/definitions/*` and relative files (`other.json`, `other.json#/$defs/X`), `allOf`
(merged into one object), `title`, `description`, `default`, `deprecated`, `format`,
constraint keywords above. Inline nested objects and enums become named types called
`<Parent><PropertyPascal>` (array items: `<Parent><PropertyPascal>Item`). `oneOf`/`anyOf` that
are only `X | null` become nullable `X`; any other union maps to `any` with warning `SG2001`.
Name collisions get a numeric suffix with warning `SG2002`. Unresolvable `$ref` is error `SG1002`.
Root type name: `title`, else the file name without extensions, PascalCased.

## 4. Template language: Liquid (LiquidJS)

Chosen for: no arbitrary code in templates (safe to share sets), whitespace control
(`{%- -%}`), filters, `include`/`render` partials, `layout`/`block` inheritance, a maintained
TypeScript implementation that also runs in a browser, and an in-memory template map (so the
resolver, not LiquidJS, decides where files come from). Engine settings: `strictFilters: true`,
`strictVariables: false`, `greedy: false`, `jsTruthy: false`, extension `.liquid`.

Templates refer to each other by **name without extension**: `{% render 'header' %}`,
`{% include 'property' %}`. Names may contain `/` (`partials/doc-comment`).

### Built-in filters (registered by core, available to every set)

| Filter | Example | Result |
| --- | --- | --- |
| `pascal_case`, `camel_case`, `snake_case`, `kebab_case`, `constant_case` | `"user id" \| pascal_case` | `UserId` |
| `type` | `prop.typeRef \| type` | the target type expression (section 6) |
| `identifier` | `"class" \| identifier` | escaped per the set's `reservedWords` + `escapeIdentifier` |
| `indent: n` | `text \| indent: 4` | every line but blank ones prefixed by n spaces |
| `comment: prefix` | `doc \| comment: "/// "` | each line prefixed, trailing spaces trimmed |
| `quote` | `value \| quote` | JSON string/number literal |
| `json` | `obj \| json` | compact JSON |

Case helpers split on non-alphanumerics, case changes and letter/digit boundaries, keep
all-caps acronyms of length ≤ 2 (`IOStream` → `io_stream`), and never produce a leading
digit (prefix `_`).

## 5. Template sets

### 5.1 Layout

```
<set-root>/<set-name>/
  template-set.json
  class.liquid
  enum.liquid
  header.liquid
  partials/doc-comment.liquid
```

### 5.2 Manifest `template-set.json`

```json
{
  "name": "csharp",
  "displayName": "C#",
  "extends": null,
  "fileExtension": ".cs",
  "newline": "lf",
  "options": { "namespace": "Generated", "nullableReferenceTypes": true },
  "naming": { "type": "pascal", "property": "pascal", "enumMember": "pascal", "file": "pascal" },
  "reservedWords": ["class", "namespace", "object", "string"],
  "escapeIdentifier": "@{{ name }}",
  "typeMap": {
    "string": "string", "integer": "int", "number": "double", "boolean": "bool", "any": "object",
    "string:date-time": "DateTimeOffset", "string:uuid": "Guid", "integer:int64": "long"
  },
  "typeExpressions": {
    "named": "{{ name }}",
    "array": "List<{{ items }}>",
    "map": "Dictionary<string, {{ values }}>",
    "nullable": "{{ type }}?"
  },
  "outputs": [
    { "template": "class", "for": "object", "path": "{{ type.names.file }}{{ set.fileExtension }}" },
    { "template": "enum",  "for": "enum",   "path": "{{ type.names.file }}{{ set.fileExtension }}" }
  ]
}
```

- `for`: `object` | `enum` | `type` (both) | `schema` (once per input file) | `once` (once per run, e.g. a barrel `index.ts` or `__init__.py`).
- `path` is a Liquid template rendered with the same context as the file; it is relative to the target's output dir and must not escape it (`..` → error `SG3003`).
- Optional per output: `"when": "<liquid expression>"` rendered as `{% if <expr> %}`; output skipped when false. `"options"` keys override set options for that output.
- `typeMap` keys: `<primitive>` or `<primitive>:<format>`; format match wins. `typeExpressions.nullable` is applied only when the property is nullable or (per option `optionalAsNullable`, default `false`) not required.
- `naming` values: `pascal` | `camel` | `snake` | `kebab` | `constant` | `preserve`.

### 5.3 `extends` and merging

A manifest with `"extends": "<set>"` inherits everything from that set. Merge rules: scalar
fields override; `options`, `naming`, `typeMap`, `typeExpressions` merge key by key;
`reservedWords` union; `outputs` replace the parent list **unless** the child gives
`"outputsMode": "append"`. Template files are inherited by name; a child file shadows the
parent's file of the same name. Cycles → error `SG3002`.

### 5.4 Layered resolution

A set name resolves by searching **layers** in order; the first layer that holds
`<name>/template-set.json` *or any file of that set* takes part:

1. **project** layer(s): each dir in the project's `templateDirs` (default `["templates"]`, relative to the project file);
2. **user** layer: `~/.structogen/templates`;
3. **plugin** layer: template sets registered by plugins (built-ins included).

For one set name, layers stack **file by file**: a file found in a higher layer shadows the
same file below. A higher-layer `template-set.json` may be partial; it is merged over the lower
layer's manifest with the 5.3 rules (implicitly, without `extends`). So a project holding only
`templates/csharp/header.liquid` changes the header of every C# file and nothing else.

`TemplateSetResolver.resolve(name)` returns a `ResolvedTemplateSet`:

```ts
export interface ResolvedTemplateSet {
  name: string;
  manifest: TemplateSetManifest;                     // fully merged
  templates: Record<string, string>;                 // name (no ext) -> source
  origins: Record<string, 'project' | 'user' | 'plugin'>; // per template + 'template-set.json'
  filters: Record<string, (...args: any[]) => unknown>;    // plugin-provided extras
}
```

### 5.5 Eject

`ejectTemplateSet(name, destDir, files?)` copies the resolved (merged) files of a set, or only
the named ones, into `<destDir>/<name>/`, writing a full manifest only when the whole set is
ejected. It never overwrites an existing file unless `force`. This is what "edit the built-in
templates" means for a consumer.

## 6. Render context

One context object per output file:

```ts
{
  structogen: { version: string },
  set: { name, displayName, fileExtension },
  options: { ...merged set options, ...target options, ...output options },
  target: { name, outputDir },
  schema: { source, rootType },          // the file the current type came from
  type: TypeView | undefined,            // for: object|enum|type
  types: TypeView[],                     // all types of the run (for: once) or of the file (for: schema)
  header: string,                        // project `header` rendered, '' if none
}

TypeView = {
  name, kind, description, isRoot, source, pointer,
  names: { type, file, pascal, camel, snake, kebab, constant },   // `type`/`file` follow manifest naming
  properties: PropertyView[],
  values: EnumValueView[],               // enums
  imports: string[],                     // names of other named types referenced (deduped, sorted)
}
PropertyView = {
  name,                                   // JSON name
  identifier,                             // cased per naming.property, then escaped
  type,                                   // full type expression incl. nullable wrapping
  baseType,                               // without nullable wrapping
  typeRef,                                // structured TypeRef for the `type` filter
  required, nullable, isArray, isMap, isNamed, description, default, deprecated, format, constraints,
}
EnumValueView = { value, identifier, isString }
```

The `type` filter maps a `TypeRef` through `typeMap`/`typeExpressions` of the current set.

**Determinism:** no timestamps or absolute paths in the default context; the same inputs
produce byte-identical outputs. Line endings follow the manifest `newline` (`lf` default,
`crlf` optional); a trailing newline is ensured; trailing spaces on lines are kept as rendered.

## 7. Engine pipeline (`StructogenEngine`)

```ts
const engine = new StructogenEngine({ fileSystem, baseDir, logger?, plugins: StructogenPlugin[],
                                      userTemplateDir?: string });
await engine.loadProject(projectFilePath)        // -> LoadedProject (config + diagnostics)
await engine.generate(request)                   // -> GenerateResult
await engine.preview(request)                    // same, nothing written; returns file contents
await engine.validate(schemaPaths)               // -> Diagnostic[]
engine.listTemplateSets()                        // names + origin layers
await engine.ejectTemplates(set, destDir, files?, force?)
```

`generate` steps: resolve schema globs → parse all schemas into one `SchemaModel` (errors
stop the run) → for each target: resolve its set, build contexts, render every output, check
for path collisions (`SG3004`) → write files through `FileSystem` (or return them for
preview/dry-run) → `GenerateResult { success, outputFiles: string[], files?: GeneratedFile[],
diagnostics: Diagnostic[], errors: string[] }`. Template errors report set, template name,
line and column (`SG3001`). `check` mode compares rendered content with the files on disk and
reports stale ones (for CI) without writing.

## 8. Plugins

```ts
export interface StructogenPlugin {
  name: string;                                   // package name
  templateSets?: Array<{ name: string; dir: string }>;  // dir = absolute path of the set folder
  filters?: Record<string, (...args: any[]) => unknown>; // global extra filters
  initialize?(context: StructogenPluginContext): void | Promise<void>;
}
```

A plugin module's default export (or named export `plugin`) is a `StructogenPlugin`. Built-ins
are the six `structogen-generator-*` packages; the CLI and desktop import them statically.
Discovery: explicit `plugins` in the project file (module specifiers resolved from the project
dir); otherwise automatic: `structogen-generator-*` and `@*/structogen-generator-*` in the
project's `node_modules`, plus (desktop and CLI) `~/.structogen/plugins/*`. A plugin template
set with the same name as a built-in shadows it (plugin layer order: explicit, discovered,
built-in).

## 9. Project file `structogen.json`

```json
{
  "schemas": ["schemas/**/*.json"],
  "exclude": ["schemas/drafts/**"],
  "outputDir": "generated",
  "templateDirs": ["templates"],
  "header": "Generated by Structogen {{ structogen.version }}. Do not edit.",
  "plugins": [],
  "targets": {
    "csharp": { "options": { "namespace": "Acme.Models" } },
    "typescript": { "outputDir": "web/src/models" },
    "ts-zod": { "templateSet": "my-zod-set" }
  }
}
```

Target key = target name; `templateSet` defaults to the key; `outputDir` defaults to
`<outputDir>/<target>`. All paths are relative to the project file. Globs use picomatch
syntax. The engine validates the project file and reports unknown keys as warnings (`SG4001`).

## 10. CLI surface

```
structogen init [--targets csharp,typescript] [--force]
structogen generate [-p structogen.json] [-s schema...] [-o dir] [-t target...] [--dry-run] [--check]
structogen validate [-p structogen.json] [schema...]
structogen templates list [-p ...]
structogen templates show <set> [template]
structogen templates eject <set> [template...] [--to templates] [--force]
structogen plugins list [-p ...]
```

Without a project file, `generate` needs `-s` and `-t` (targets = set names) and uses
defaults. Exit codes: 0 ok, 1 diagnostics with errors or stale files under `--check`, 2 usage.

## 11. Built-in sets (minimum content)

| Set | Outputs | Notes |
| --- | --- | --- |
| `csharp` | class (record-style class with `{ get; set; }`, `[JsonPropertyName]`), enum (`[JsonConverter(typeof(JsonStringEnumConverter))]` for string enums) | option `namespace`, `nullableReferenceTypes` |
| `typescript` | interface per object, string-union type or `enum` per enum (option `enumStyle`), `index.ts` barrel (`once`) | `?:` for non-required |
| `javascript` | ES module class with JSDoc typedefs and a constructor from a plain object, frozen enum objects, `index.js` barrel | |
| `python` | `@dataclass` per object, `Enum` per enum, `__init__.py` (`once`) | snake_case properties, `Optional[...]`, field ordering: required first |
| `java` | POJO with getters/setters, enum | option `package`; path follows package folders |
| `cpp` | header-only struct per object, `enum class`, includes for referenced types | option `namespace`; `std::optional`, `std::vector`, `std::map` |

Every built-in renders the project `header` through its `header` partial using its own comment
syntax, so a consumer overrides the header text in the project file and its form per language
with one partial.
