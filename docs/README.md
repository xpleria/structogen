# Structogen documentation

User documentation for Structogen, the template-driven code generator for JSON Schema. Start with the [project README](../README.md) for an overview and quick start.

| Document | Read it to... |
| --- | --- |
| [cli.md](cli.md) | Use the `structogen` command: `init`, `generate`, `validate`, `templates`, `plugins`; all options and exit codes. |
| [project-file.md](project-file.md) | Configure a project with `structogen.json`: schemas, targets, output folders, template folders, plugins, header. |
| [template-authoring.md](template-authoring.md) | Customize or write template sets: folder layout, `template-set.json`, layers and per-file overrides, `extends`, ejecting, render context, filters, partials, type mapping, whitespace pitfalls, and two worked examples. |
| [plugins.md](plugins.md) | Package template sets and Liquid filters as an npm plugin; how plugins are discovered, loaded and ordered. |
| [diagnostics.md](diagnostics.md) | Look up an `SG` diagnostic code: severity, meaning and fix. |

## Suggested reading order

1. [../README.md](../README.md): what Structogen is and the four-step customization path.
2. [cli.md](cli.md) and [project-file.md](project-file.md): everyday use.
3. [template-authoring.md](template-authoring.md): when the generated code is not what you want.
4. [plugins.md](plugins.md): when you want to share templates or add filters.
5. [diagnostics.md](diagnostics.md): when a run reports a code.

## Conventions used in these documents

- Commands are written as `structogen ...`. In a repository checkout, run `node packages/cli/bin/structogen.js ...` after `pnpm build`.
- Transcripts were captured on Windows with Node.js 24, using a scratch copy of [`test/fixtures/shop`](../test/fixtures/shop/) or a small project described in the example. Work in a copy so generation does not modify the fixture. Transcripts combine stdout and stderr. `C:/proj` or `C:\proj` replaces the scratch directory; an explicit `...` marks omitted output.
- Built-in template sets are in `packages/generators/structogen-generator-<lang>/templates/<lang>/`; each generator package has a README with the output it produces for the shop example.

## Technical tiers

The user guide above sits at the root of this tree. Facts about how Structogen is built are in tier folders, in authority order; a tier folder exists only once it has content.

| Tier | Holds |
| --- | --- |
| [`03-architecture/`](03-architecture/00-architecture-index.md) | How the software is built: packages, engine pipeline, supported JSON Schema subset. |
| [`04-development/`](04-development/00-development-index.md) | How it is maintained: dependency overrides and patches. |
| [`07-decisions/`](07-decisions/00-decisions-index.md) | Accepted decisions with permanent IDs. |

Not yet created: `01-ground-truth/`, `02-requirements/`, `05-testing/`, `06-user-guide/`. A higher tier governs a lower one.

## Documentation conventions

### Boundary and authority

- Normative facts include requirements, rules, accepted decisions, and conventions; they remain settled even if implementation is incomplete. Descriptive facts state what code, tests, tooling, and the product do now.
- Keep status, progress, plans, to-do lists, proposals, open questions, and deploy records out of this facts tree. Implementation status for a normative fact belongs in the separate work-lifecycle records; the requirement itself stays here.
- A proposed decision is not settled. Add it here only after owner acceptance. Never infer a normative fact from code when an authoritative document exists. If code and an authoritative document disagree, record the conflict in the work-lifecycle records and do not change either side as part of a documentation migration.
- A claim enters this tree only after verification against current code, tests, or an owner ruling. Record claims that cannot yet be verified as “to verify” in the work-lifecycle records.
- Links point inward: facts may link to other fact files, but not to lifecycle records whose paths or status can change.

### Names, order, and hierarchy

- Use lowercase-hyphen names with a two-digit prefix: `NN-topic-slug.md` or `NN-topic-slug/`. The slug names the topic, not only the role. Root `README.md` files and root agent-instruction files keep their conventional names.
- Numbers are local to each directory, shared by files and folders, and express suggested reading order (dependencies first, then importance), never chronology. Allocate with gaps; `00` is reserved for an index and `99` for an evidence appendix. Do not encode a parent's number into a child's prefix.
- Within each tree, a name minus its number is unique. Use no version, status, or date suffixes. A file promoted to a folder keeps its number and slug; its children start a fresh sequence.
- Every subfolder has `00-<folder-slug>-index.md`. An index states the folder's scope, gives a reading guide, and lists each child with a link, the question it answers, and status where relevant. Keep indexes to summaries; do not duplicate substantive content.

### Headers and retrieval

- Every Markdown file except a tree-root entry file starts with an H1 topic title, then `Scope`, `Keywords`, `Status`, `Updated` (ISO date), and `Sources`. Use `Status: docs: current` for current facts; the lifecycle literals are `lore`, `forge: active|paused|blocked`, and `horizon: deferred|idea`. Omit a field only when it genuinely does not apply.
- `Sign-off` is required on every forge topic index and on a lore or horizon topic index created by a lifecycle transition. It is omitted from generic tier indexes and from topic indexes not created by a transition.
- One file answers one question. Use headings with the disambiguating nouns, define terms once, and cross-link rather than duplicate. Use relative links that resolve from the file containing them. Cite code as `path:line` or `path` plus symbol, and re-check anchors when cited files change.

### Evidence, helpers, and generated files

- Keep evidence only while a live statement cites it. Place it in the owning topic's `99-<topic-slug>-evidence/` appendix, with `00-<topic-slug>-evidence-index.md` describing every file, the statement it supports, and how it was produced. Evidence files are descriptive lowercase-hyphen names and are exempt from reading-order numbering.
- Do not put runnable code, generated files, sidecars, or caches in either documentation tree. Reusable helpers belong in the project's tooling location and are cited by path and command; delete throwaway helpers once their output is captured. Exclude engine/framework caches using that tool's mechanism and ignore sidecars in version control.

### Split, group, and collapse defaults

- Split a file when it answers multiple separable questions, mixes statement kinds, or exceeds about 300 lines (unless its index records why no split seam exists).
- Promote a file to a folder when a split yields at least three related subtopics or the parts need their own evidence. Group related siblings when a folder has more than about 12 numbered entries, excluding `00` and `99`.
- Collapse a folder with at most one content file besides its index; merge files that must always be read together and total under about 150 lines; delete empty files/folders and update the parent index.
- A folder normally needs at least two content children. Case A's three required lifecycle tier folders are the explicit exception: keep each required folder and index even while empty; do not fabricate topics to satisfy the threshold. A required horizon topic folder may contain only its required index, and a horizon tier may contain a single owner-approved topic; keep these prompt-required structures rather than inventing placeholder work. Documentation tier folders remain content-driven as described above.
