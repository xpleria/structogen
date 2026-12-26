# Generation engine

- **Scope:** How Structogen is divided into packages, how a run goes from JSON Schema to files, and which schema features it understands.
- **Keywords:** architecture, packages, engine, pipeline, FileSystem, IPC, JSON Schema subset, determinism
- **Status:** docs: current
- **Updated:** 2026-12-26
- **Sources:** `packages/core/src/engine/structogen-engine.ts`; `packages/core/src/schema/parser.ts`; `packages/common/src/types.ts`; `packages/desktop/electron/main.ts`

## Principle

Every generated file comes from a Liquid template. A target language is a **template set**: a
folder with a `template-set.json` manifest and `.liquid` files, not TypeScript code that builds
strings. Plugins contribute template sets, and code only for what a template cannot express
(extra filters).

## Packages

| Package | Owns |
| --- | --- |
| `@xpleria/structogen-common` | Types shared by every layer: schema model (`types.ts`), diagnostics, project config, requests and results, the IPC contract (`ipc-api.ts`). |
| `@xpleria/structogen-utils` | `FileSystem` interface, path helpers, logger, platform. |
| `@xpleria/structogen-core` | Schema parser, naming, template resolver and renderer, project loader, plugin loader, `StructogenEngine`. |
| `packages/generators/structogen-generator-*` | The six built-in plugins: C#, TypeScript, JavaScript, Python, Java, C++. |
| `@xpleria/structogen-cli` | The `structogen` command. |
| `@xpleria/structogen-desktop` | Electron main process: runs the engine and answers IPC calls. |
| `@xpleria/structogen-frontend` | Angular UI. |

Boundaries:

- The engine reads and writes only through `FileSystem`, so tests can run it in memory.
  Plugin modules are the exception: `plugins/node-loader.ts` loads them through Node.
- The engine runs in the Electron main process. The UI imports only `structogen-common` and
  reaches the engine over IPC (`contextIsolation` on, `nodeIntegration` off).
- The CLI and the desktop app use the same engine.

## Run pipeline

1. Load the project file and find the schema files.
2. Parse all schemas into one `SchemaModel`. Schema errors stop the run.
3. For each target, resolve its template set through the layers and build the render contexts.
4. Render every output and check for path collisions.
5. Write the files, return them (preview), or compare them with the files on disk (check).

The same inputs give byte-identical output: no timestamps or absolute paths by default, and
line endings follow the manifest's `newline` (`lf` unless set). Inline types are ordered by
source location within their file.

## Supported JSON Schema subset

Templates never see raw JSON Schema, only the normalized model.

- `type` (a `"null"` member makes it nullable), `properties`, `required`, `enum`, `const`,
  `items`, `additionalProperties` (a schema becomes a map), `allOf` (merged into one object).
- `$ref` to `#/$defs/*`, `#/definitions/*` and relative files.
- `title`, `description`, `default`, `deprecated`, `format`, and the numeric, length, pattern
  and item-count constraints.
- Inline nested objects and enums become named types: `<Parent><Property>`, with `Item`
  appended for array items.
- `oneOf`/`anyOf` that only mean "X or null" become a nullable X. Other unions become `any`
  with warning `SG2001`.

## Where the details are

[Template authoring](../template-authoring.md) covers manifests, layers, the render context and
filters; [plugins](../plugins.md) covers plugin loading; [project file](../project-file.md),
[CLI](../cli.md) and [diagnostics](../diagnostics.md) are references.
