# Delivery plan

- **Scope:** The branch-by-branch order in which template-driven generation and the rest of the product are built, with each branch's done-check.
- **Keywords:** plan, branches, merge order, done-check, skeleton, parallel work
- **Status:** forge: active
- **Updated:** 2026-12-11
- **Sources:** [10-template-system-design.md](10-template-system-design.md)

Every step is a branch from `main`, merged back with `git merge --no-ff` after the Orchestrator's audit (diff read, `pnpm -r build`, `pnpm test`, typecheck). Parallel steps own disjoint folders.

| Step | Branch | Owns | Done-check |
| --- | --- | --- | --- |
| 0 | `design/template-driven-generation` | this forge topic | merged |
| 1 | `feature/core-skeleton` | `common` types, `core/src/naming`, Vitest setup, new deps (`liquidjs`, `picomatch`) | build + `pnpm test` green |
| 2a | `feature/schema-parser` (parallel with 2b) | `core/src/schema/` | parser tests for every subset rule and diagnostic code in design §3 |
| 2b | `feature/template-engine` (parallel with 2a) | `core/src/templates/` | filter tests, resolver layering/merge/extends tests, eject tests, render error locations |
| 3 | `feature/engine-pipeline` | `core/src/engine/`, `core/src/project/`, `core/src/plugins/`, `core/src/index.ts` | end-to-end test: schema + inline template set → files via in-memory FileSystem; check mode; collisions |
| 4a | `feature/builtin-sets-1` (parallel with 4b, 5) | csharp, typescript, javascript generator packages | golden-file tests per set on a shared fixture schema; generated TS/JS type-checks with `tsc`; C# compiles if `dotnet` exists |
| 4b | `feature/builtin-sets-2` | python, java, cpp generator packages | golden tests; `python -m py_compile`, `javac`, `g++ -fsyntax-only` where available |
| 5 | `feature/cli` | `packages/cli` | CLI integration tests (init → generate → check → eject → override header → regenerate) |
| 6 | `feature/desktop-app` | `packages/desktop`, `packages/frontend` | IPC wired to engine; UI: open project, schemas, per-target preview, template editor with origin layer + eject, generate; frontend unit tests; app starts |
| 7 | `docs/template-driven-generation` | `docs/`, `README.md`, `README.json`, horizon topic | facts verified against code; links resolve |
| 8 | `ci/tests` | `.github/workflows/build.yml` | workflow runs build, typecheck, test |
