# Progress

- **Scope:** The single status source for the template-driven generation workstream.
- **Keywords:** progress, status, merged branches, audits, subagents, open items
- **Status:** forge: active
- **Updated:** 2026-12-11
- **Sources:** git history of `main`; [20-delivery-plan.md](20-delivery-plan.md)

## Status

| Step | State | Merge commit | Notes |
| --- | --- | --- | --- |
| 0 design | merged | (design merge) | Orchestrator-authored design and defaulted decisions. |
| 1 core-skeleton | merged | (skeleton merge) | Schema model types, naming, Vitest, liquidjs/picomatch; `FileSystem.isDirectory` + `MemoryFileSystem` followed in `feature/fs-isdirectory`. |
| 2a schema-parser | merged | `eb1921e` | Gaps closed in `fix/schema-parser-gaps` (`15c73e4`). |
| 2b template-engine | merged | `6e32817` | Manifest, layered resolver, renderer, filters, eject. |
| — ipc-contract | merged | `2e885cc` | Renderer↔main contract in `common/src/ipc-api.ts`. |
| 3 engine-pipeline | merged | `27bb1e5` | Engine, project loader, plugins, render context. |
| — shared fixtures | merged | `40181e9` | `test/fixtures/shop`, `test/support/golden.ts`. |
| 4a builtin-sets-1 | in progress | | csharp, typescript, javascript. |
| 4b builtin-sets-2 | in progress | | python, java, cpp. |
| 5 cli | in progress | | |

Tests on `main` after `40181e9`: 13 files, 104 tests passing.

## Delegation log

- 2a parser — Engineer (GPT-6.1 Terra); audit: read diff, re-ran suite; first pass left ordering/ref gaps, closed by a second Engineer pass (13 schema tests).
- 2b template engine — Engineer; audit: read resolver/renderer/type-mapper, re-ran suite (30 tests).
- 3 engine pipeline — Full-Stack Developer (Sonnet); audit: suite (97 tests), typecheck of core, cli, desktop, generators.
- 4a/4b sets — Full-Stack Developer ×2; 5 CLI — Engineer. Pending audit.

## Scope facts and known limitations

- Inline types are ordered by source location within a file, not strictly by depth-first discovery order (deterministic either way).
- Enum member identifiers are not checked for collisions (`"in-progress"` and `"in_progress"` both map to `InProgress`).
- `STRUCTOGEN_VERSION` in core is a constant; CLI and desktop pass their own package version.
- A plugin's set cannot `extends` a same-named set from a lower-priority plugin (the resolver takes the first plugin set with that name).

## Open items

- Pushing to `github.com/xpleria/structogen` needs a GitHub credential on the build machine (none stored as of 2026-12-11); all merges are local until then.
- Finished worktrees under `../structogen-wt/` and merged branches await cleanup (removal needs owner approval).
