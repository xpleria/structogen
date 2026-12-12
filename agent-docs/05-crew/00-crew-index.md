# Crew

- **Scope:** Which agents work on Structogen, what each takes here, how they are reached, and the rules they work by.
- **Keywords:** crew, roles, orchestrator, junior developer, Corelia, Xeyron, threads, crew_send, worktrees, tasks
- **Status:** current
- **Updated:** 2026-12-12
- **Sources:** Chief of Staff crew setup (owner's go, Discord message `1581089726709112903`); Hermes skill `agent-crew`; Office `docs/10-priorities`

The crew is who does the work, independent of the lifecycle in `01-lore/`–`03-horizon/`. The
crew-wide rules (message format, reports, audits, subagent routes) live in the Hermes skill
`agent-crew`; this page holds only Structogen's facts. Where they differ, this page wins.

## Read first

Every crew member, before the first task in this project:

1. `AGENTS.md` (repo root) — documentation and work-tracking rules.
2. This page.
3. The forge topic named in your task (`agent-docs/02-forge/`), especially its progress file.

**Project:** Structogen — JSON Schema → code generator (TypeScript, pnpm monorepo: core engine,
CLI, Electron + Angular desktop, Liquid template sets for C#, TypeScript, JavaScript, Python,
Java, C++). **Repo:** `D:/Desk/Workspace/TS/Apps/structogen`, remote
`github.com/xpleria/structogen`, branch `main`. This is not TPOM: no Unreal, no game runs.

## Roles

| Role | Agent | Takes here |
| --- | --- | --- |
| Orchestrator | Corelia (Opus 5.5), profile `default` | Planning, design, core/engine changes, decisions, verification, merges to `main`, pushes, crew tasks |
| Junior Developer | Xeyron (Haiku 5.5), profile `junior-developer` | Chores to an exact spec: doc fixes, link checks, build-and-test runs, data entry in template sets or fixtures, docs-only branches. No design choices, no open debugging |

Project priority is **Medium** (Office `docs/10-priorities`): High projects get first call on
shared crew members when they compete. Other crew members are not assigned to Structogen.

## Communication

| Who | Bot | Thread |
| --- | --- | --- |
| Orchestrator | Corelia | `1580748195875790880` |
| Junior Developer | Xeyron | `1581089880853713040` |
| Chief of Staff | — | `1581022624891277443` (machine use) |

- Send every crew message with `crew_send.py` and **always `--project structogen`** (sends
  without it fail):
  `python3 C:/Users/illus/AppData/Local/hermes/crew/crew_send.py --from <profile> --project structogen --to <role> --type <ack|status|question|answer|blocker|report|task> --ref "<topic> @ <branch> <commit>" --reply "<need or none>" --body <file>`
- Every stop ends with a crew message to the Orchestrator (`ack`, `status`, `blocker` or
  `report`). A chat reply in your own thread reaches only the owner.
- Body files: fresh name in your scratch folder, written before the send.
- Machine-heavy runs (desktop packaging, the full test suite while another project measures)
  are booked with the Chief of Staff; editing, docs, git and single test files need no booking.

## Worktrees and branches

- Never work in the main checkout `D:/Desk/Workspace/TS/Apps/structogen`; it is the
  Orchestrator's.
- Each task names its branch. Create your worktree under
  `D:/Desk/Workspace/TS/Apps/structogen-wt/<branch-slug>` with
  `git worktree add -b <branch> <path> origin/main` (reuse the branch without `-b` if it exists).
- Install once per worktree: `pnpm install --frozen-lockfile`.
- Commit on your branch and `git push -u origin <branch>`. Do not merge into `main`, push to
  `main`, delete branches or remove worktrees; the Orchestrator verifies and merges.
- Checks before a report, as your task requires: `pnpm -r build`, `pnpm -r lint`,
  `pnpm -r typecheck`, `pnpm test`, `pnpm --filter @xpleria/structogen-frontend test --watch=false`.
  Run them in the background with completion notification and quote the summary lines.

## Tasks

One line per task, kept on `main` by the Orchestrator.

| Given | Agent | Task | Branch | Why this role | Closed |
| --- | --- | --- | --- | --- | --- |
| 2026-12-12 | Xeyron | Check every relative Markdown link in the repo; fix links with one obvious target, list the rest | `docs/link-check` | Mechanical, script-checkable, docs only | 2026-12-12: 27 files, 54 links, 0 broken; no change |
