# Progress

- **Scope:** The single status source for the template-driven generation workstream.
- **Keywords:** progress, status, merged branches, audits, subagents, open items
- **Status:** forge: delivered locally; awaiting owner review and push
- **Updated:** 2026-12-11
- **Sources:** git history of `main`; [20-delivery-plan.md](20-delivery-plan.md)

## Status

| Step | State | Notes |
| --- | --- | --- |
| 0 design | merged | Orchestrator-authored design and defaulted decisions. |
| 1 core-skeleton | merged | Schema model types, naming, Vitest, liquidjs/picomatch; `FileSystem.isDirectory` + `MemoryFileSystem` in `feature/fs-isdirectory`. |
| 2a schema-parser | merged | `eb1921e`; gaps closed in `fix/schema-parser-gaps` (`15c73e4`). |
| 2b template-engine | merged | `6e32817`. Manifest, layered resolver, renderer, filters, eject. |
| — ipc-contract | merged | `2e885cc`. Renderer↔main contract in `common/src/ipc-api.ts`. |
| 3 engine-pipeline | merged | `27bb1e5`. Engine, project loader, plugins, render context. |
| — shared fixtures | merged | `40181e9`. `test/fixtures/shop`, `test/support/golden.ts`. |
| 4a builtin-sets-1 | merged | csharp, typescript, javascript. |
| 4b builtin-sets-2 | merged | python, java, cpp. |
| 5 cli | merged | init, generate (dry-run/check), validate, templates list/show/eject, plugins list. |
| 6 desktop main | merged | All IPC channels on the engine; built-in templates shipped as `resources/templates`; smoke hook. |
| 7 frontend | merged | Angular UI: start, schemas, targets, template editor with layers, override/revert/eject, output preview/generate/check; mock bridge for browser use. |
| — core follow-ups | merged | `TypeView.references`, `defaultEnumMember`, `plugins: []` disables discovery, single render, SG2005/SG2006 collisions. |
| — CI | merged | `ci/tests`: frozen install, .NET 9 / JDK 21 / Python toolchains, build, lint, typecheck, tests, frontend tests, CLI fixture run. |
| 8 docs | merged | README + `docs/` (template authoring, CLI, project file, plugins, diagnostics); audited by Reviewer, examples re-run. |
| — late fixes | merged | defs-only root is info; `-t/-s` comma lists; cross-drive paths; eject hint for inactive dirs; Vitest timeout. |

## Verification on `main` (orchestrator-run)

- `pnpm install --frozen-lockfile`, `pnpm -r build`, `pnpm -r lint` (0 errors, 2 `no-explicit-any` warnings in desktop), `pnpm -r typecheck`: all exit 0.
- `pnpm test`: 23 files, 180 passed, 2 skipped (java/cpp compile checks: no `javac`/`g++` on this machine).
- Frontend: `pnpm --filter @xpleria/structogen-frontend test --watch=false`: 53 passed.
- Generated-code compile checks: C# (`dotnet`, warnings as errors), TypeScript (`tsc --strict`), JavaScript (`node --check`, `tsc --checkJs`), Python (`py_compile` + import) run in the test suite; Java (`javac -Xlint:all -Werror`, JDK 21) and C++ (`g++ -std=c++17 -Wall -Wextra -Werror`, gcc 14) run once via Docker on the goldens: clean.
- CLI on `test/fixtures/shop` with all six targets: exit 0; output to another drive verified.
- Packaged desktop app (desktop agent's run, `electron-forge package`): smoke JSON listed the six built-in sets, renderer loaded. Installers (`make`) not built.

## Delegation log

- 2a parser — Engineer; first pass left ordering/ref gaps, closed by a second Engineer pass.
- 2b template engine — Engineer; audit: read resolver/renderer/type-mapper, re-ran suite.
- 3 engine pipeline — Full-Stack Developer; audit: suite, typecheck of core, cli, desktop, generators.
- 4a/4b sets — Full-Stack Developer ×2; audit: merged-suite run, Docker compile of java/cpp goldens.
- 5 CLI — Engineer; merged-suite run exposed stale generator `dist` resolution → Vitest aliases to sources.
- 6 desktop main, 7 frontend — Full-Stack Developer ×2; audit: merged build/typecheck/tests, screenshots reviewed.
- Core follow-ups — Engineer (first dispatch stalled on a wrong log path; re-dispatched).
- Docs — Full-Stack Developer wrote; Reviewer (GPT-6.2 Sol) audited every claim and re-ran examples; found the cross-drive and eject-hint bugs.

## Scope facts and known limitations

- Inline types are ordered by source location within a file, not strictly by depth-first discovery order (deterministic either way).
- `STRUCTOGEN_VERSION` in core is a constant; CLI and desktop pass their own package version.
- A plugin's set cannot `extends` a same-named set from a lower-priority plugin.
- JavaScript set: nested arrays of object types (`T[][]`) are copied, not converted to class instances. C++ set: two types referring to each other by value are unsupported. Python set: no `to_dict`/`from_dict`. Java set: no `equals`/`hashCode`/`toString`.
- C# set needs .NET 9+ (`JsonStringEnumMemberName`).
- Desktop UI: template editor is a plain textarea (no highlighting); schemas are read-only; targets can't be added/removed in the UI; no confirmation on eject/revert; the mock bridge is bundled in the production renderer (~188 kB total).
- Desktop: a fresh checkout needs Electron's install script (`pnpm approve-builds` or `node install.js` in the electron package) before `electron-forge package`. Loading user/project plugins in the packaged app is wired but untested.

## Open items

- Pushing to `github.com/xpleria/structogen` needs a GitHub credential on the build machine (none stored as of 2026-12-11); all merges are local until then. CI has therefore not run.
- Finished worktrees under `../structogen-wt/` and merged branches await cleanup (removal needs owner approval).
- Defaulted decisions in [30-defaulted-decisions.md](30-defaulted-decisions.md) await owner confirmation.
