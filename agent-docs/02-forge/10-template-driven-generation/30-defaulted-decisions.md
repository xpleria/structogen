# Defaulted decisions

- **Scope:** Choices the Orchestrator made under the owner's hand-over ("take over the project and finish it") and the owner has since confirmed. Each is applied in code.
- **Keywords:** decisions, defaulted, template language, LiquidJS, template set, layering, project file, determinism, vitest
- **Status:** forge: active
- **Updated:** 2026-12-26
- **Sources:** owner brief (Discord message 1580748195875790880); [10-template-system-design.md](10-template-system-design.md)

Status literal per row: **DECIDED** (owner ruling, cited) or **APPROVED** (Orchestrator choice, confirmed by the owner). None of these is a settled fact for `docs/` until the owner accepts the work.

*Ruling* 2026-12-26: asked to "Confirm the design choices Corelia made for Structogen", the owner chose "confirm all" in the Office web app (question `q-2026-12-19-structogen-01`, answer id `2bf8974b2f8df51f9a5d685191b3cea5`, relayed in Discord message 1586366166517948419). It settles P-003 to P-009. It confirms the choices; it is not acceptance of the whole topic.

| ID | Decision | Status | Reasoning | Alternatives considered |
| --- | --- | --- | --- | --- |
| P-001 | Every generated file comes from a template file; built-in templates ship with Structogen; consumers edit, override or replace them. | DECIDED (owner, msg 1580748195875790880) | Owner brief. | — |
| P-002 | Template language is Liquid, rendered with LiquidJS. | APPROVED (owner, 2026-12-11) | No code execution in templates (sets are safe to share), whitespace control, filters, partials and layout inheritance, maintained TS implementation that also runs in the browser (live preview), in-memory template map so Structogen controls file resolution. | Handlebars (needs helpers for every comparison; weak whitespace control), EJS/Eta (arbitrary JS in templates), Nunjucks (slower maintenance), Mustache (too little logic). |
| P-003 | A target language is a *template set*: `template-set.json` manifest (type map, naming, reserved words, outputs) plus `.liquid` files. Plugins mainly contribute template sets and optional filters. | APPROVED (owner, 2026-12-26) | Consumers can then change type mappings and naming without code and add a whole new language with a folder. | Language classes in TypeScript with templates only for file bodies (consumer cannot change type mapping). |
| P-004 | Resolution layers: project `templateDirs` > user `~/.structogen/templates` > plugins (explicit > discovered > built-in); files shadow file by file; partial manifests merge. | APPROVED (owner, 2026-12-26) | Overriding one partial (the header) must not require copying a whole set. | Whole-set replacement only. |
| P-005 | Project file name `structogen.json`; targets keyed by name with `templateSet` defaulting to the key. | APPROVED (owner, 2026-12-26) | Same name as the product; two targets can share a set with different options. | `.structogenrc`, YAML. |
| P-006 | Output is deterministic: no timestamps or absolute paths by default; LF line endings unless the set says `crlf`. | APPROVED (owner, 2026-12-26) | Generated code is committed by consumers; unstable output causes noise and breaks `--check` in CI. | Timestamped headers. |
| P-007 | Supported JSON Schema subset as in design section 3; unsupported unions map to `any` with a warning. | APPROVED (owner, 2026-12-26) | Covers the class-file use case (objects, enums, arrays, maps, refs) without a full JSON Schema type-system translation. | Full union/discriminator support (deferred to horizon). |
| P-008 | Node packages test with Vitest (frontend already uses it). | APPROVED (owner, 2026-12-26) | One test runner in the repo; ESM-native. | Jest, node:test. |
| P-009 | The engine runs in the Electron main process; the Angular UI talks to it over IPC only. | APPROVED (owner, 2026-12-26) | Keeps file access and plugin loading out of the renderer (`contextIsolation` already on). | Engine in the renderer. |
