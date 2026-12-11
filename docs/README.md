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
