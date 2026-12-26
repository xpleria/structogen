# Progress

- **Scope:** The single status source for the template-driven generation workstream.
- **Keywords:** progress, status, merged branches, audits, subagents, open items
- **Status:** forge: delivered and pushed (CI green); all design choices confirmed; awaiting owner acceptance of the topic
- **Updated:** 2026-12-26
- **Sources:** git history of `main`; [20-delivery-plan.md](20-delivery-plan.md)

## Status

| Step | State | Notes |
| --- | --- | --- |
| 0 design | merged | Orchestrator-authored design and defaulted decisions. |
| 1 core-skeleton | merged | Schema model types, naming, Vitest, liquidjs/picomatch; `FileSystem.isDirectory` + `MemoryFileSystem` in `feature/fs-isdirectory`. |
| 2a schema-parser | merged | gaps closed in `fix/schema-parser-gaps`. |
| 2b template-engine | merged | Manifest, layered resolver, renderer, filters, eject. |
| — ipc-contract | merged | Renderer↔main contract in `common/src/ipc-api.ts`. |
| 3 engine-pipeline | merged | Engine, project loader, plugins, render context. |
| — shared fixtures | merged | `test/fixtures/shop`, `test/support/golden.ts`. |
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

## Dependency security (2026-12-11, `chore/dependency-security`)

Closed all 297 open Dependabot alerts (8 critical, 138 high, 120 medium, 31 low); `pnpm audit` 375 → 0.

- `pnpm update -r --depth Infinity` within existing ranges (Angular 21.2.x latest patch, etc.).
- Majors: Electron 41 → 45, Electron Forge 7 → 8 (ESM, Node ≥ 22.17), `@electron/fuses` 2, `@yao-pkg/pkg` latest.
- Overrides in `pnpm-workspace.yaml` for transitive packages whose parents still pin vulnerable versions: `css-what`, `glob`, `minimatch`, `tar`, `uuid`, `websocket-driver`. Remove an entry once its parent ships a fixed range.
- `patches/electron-installer-common@0.10.4.patch`: glob ≥ 9 API (named promise `glob`) for the deb/rpm makers. Not exercised on Windows.
- Follow-on fixes: desktop `main` → `.webpack/main/index.cjs` (Forge 8 webpack plugin); desktop ESLint uses `eslint-import-resolver-typescript` (ESM-only `exports` packages); frontend favicon moved into `packages/frontend/public/assets/icons` (Angular 21.2.33 rejects asset inputs outside the workspace root); CLI `pkg` targets node20 → node24 (node20 base binaries no longer published).
- Verified: frozen install, build, lint, typecheck, tests, frontend tests, CLI fixture, `pnpm audit` 0; lockfile checked against every open alert's vulnerable range (0 matches; the old lockfile matched all 297); packaged Electron 45 app smoke run (six sets, renderer loaded); `pkg` Windows exe runs `--version` and `generate --dry-run`.

## Open items

- Pushed to `origin/main` on 2026-12-11 (local commits rewritten to the GitHub noreply email first); CI green on the first run.
- Worktrees and merged branches removed; `../structogen-wt/` deleted (owner approval 2026-12-11).
- All design choices in [30-defaulted-decisions.md](30-defaulted-decisions.md) are confirmed by the owner: P-002 (LiquidJS) on 2026-12-11, P-003 to P-009 on 2026-12-26.
- Owner acceptance of the finished work is pending; the topic closes into `docs/`, lore and horizon after it.
