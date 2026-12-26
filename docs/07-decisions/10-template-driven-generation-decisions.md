# Template-driven generation decisions

- **Scope:** The accepted design decisions behind template-driven code generation, with reasons and rejected alternatives.
- **Keywords:** decisions, Liquid, LiquidJS, template set, layers, project file, determinism, JSON Schema subset, Vitest, Electron main process
- **Status:** docs: current
- **Updated:** 2026-12-26
- **Sources:** owner brief (Discord message 1580748195875790880); owner answer to `q-2026-12-19-structogen-01` (answer id `2bf8974b2f8df51f9a5d685191b3cea5`, message 1586366166517948419); owner acceptance 2026-12-26, Discord message 1586392659923304460 ("It's accepted")

IDs are permanent. While proposed, these were P-001 to P-009 with the same numbers.

| ID | Decision | Reason | Rejected alternatives | Ruling |
| --- | --- | --- | --- | --- |
| D-001 | Every generated file comes from a template file; built-in templates ship with Structogen; consumers edit, override or replace them. | The owner asked for a template file and a template language for the different files. | — | Owner brief, message 1580748195875790880 |
| D-002 | Template language is Liquid, rendered with LiquidJS. | No code execution in templates (sets are safe to share), whitespace control, filters, partials and layout inheritance, maintained TS implementation that also runs in the browser (live preview), in-memory template map so Structogen controls file resolution. | Handlebars (needs helpers for every comparison; weak whitespace control), EJS/Eta (arbitrary JS in templates), Nunjucks (slower maintenance), Mustache (too little logic). | Owner approval 2026-12-11 |
| D-003 | A target language is a *template set*: `template-set.json` manifest (type map, naming, reserved words, outputs) plus `.liquid` files. Plugins mainly contribute template sets and optional filters. | Consumers can then change type mappings and naming without code and add a whole new language with a folder. | Language classes in TypeScript with templates only for file bodies (consumer cannot change type mapping). | Owner confirmation 2026-12-26 |
| D-004 | Resolution layers: project `templateDirs` > user `~/.structogen/templates` > plugins (explicit > discovered > built-in); files shadow file by file; partial manifests merge. | Overriding one partial (the header) must not require copying a whole set. | Whole-set replacement only. | Owner confirmation 2026-12-26 |
| D-005 | Project file name `structogen.json`; targets keyed by name with `templateSet` defaulting to the key. | Same name as the product; two targets can share a set with different options. | `.structogenrc`, YAML. | Owner confirmation 2026-12-26 |
| D-006 | Output is deterministic: no timestamps or absolute paths by default; LF line endings unless the set says `crlf`. | Generated code is committed by consumers; unstable output causes noise and breaks `--check` in CI. | Timestamped headers. | Owner confirmation 2026-12-26 |
| D-007 | Structogen supports a subset of JSON Schema, listed in [Generation engine](../03-architecture/10-generation-engine.md#supported-json-schema-subset); unsupported unions map to `any` with a warning. | Covers the class-file use case (objects, enums, arrays, maps, refs) without a full JSON Schema type-system translation. | Full union/discriminator support. | Owner confirmation 2026-12-26 |
| D-008 | Node packages test with Vitest (frontend already uses it). | One test runner in the repo; ESM-native. | Jest, node:test. | Owner confirmation 2026-12-26 |
| D-009 | The engine runs in the Electron main process; the Angular UI talks to it over IPC only. | Keeps file access and plugin loading out of the renderer (`contextIsolation` already on). | Engine in the renderer. | Owner confirmation 2026-12-26 |
