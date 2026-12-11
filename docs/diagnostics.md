# Diagnostics reference

Core diagnostics carry a severity, a stable code (`SG` plus four digits), a message and, when known, a location. CLI usage errors, stale-file notices, and exceptions such as filesystem write failures can be reported without an `SG` code.

## Severities and exit codes

| Severity | Meaning | Effect on the CLI |
| --- | --- | --- |
| `error` | The run cannot produce correct output. | Exit code 1. A `generate` run with an error diagnostic does not write any generated file. |
| `warning` | Something was skipped, renamed or approximated. | Printed; exit code unaffected. |
| `info` | Something was ignored on purpose. | Printed; exit code unaffected. |

## How the CLI prints them

The CLI writes diagnostics to stderr in this form:

```
<code> <location> <message>
```

`<location>` is the file (`source`) if known, otherwise the JSON pointer or template name (`pointer`). If a location and position are available, the CLI adds `:<line>` and then `:<column>` when present. Without any location the line is `<code> <message>`. On a terminal, errors are red and the rest yellow unless `NO_COLOR` is set. A diagnostic message can span several lines (for example a missing plugin with a Node require stack).

Real examples:

```
SG1003 C:/proj/schemas/common.schema.json Root only holds definitions; no root type generated
SG3001 badf/t:2:1 Template badf/t: undefined filter: bogus_filter, file:t.liquid, line:2, col:1
SG4004 C:/proj/structogen.json Unknown target 'nope' (project defines: csharp, typescript, javascript, python, java, cpp)
```

The engine de-duplicates diagnostics with the same severity, code, message and location. The plugin loader can separately report each failed entry.

## Schema parsing (SG1xxx, SG2xxx)

| Code | Severity | Meaning and fix |
| --- | --- | --- |
| `SG1001` | error | An input schema file cannot be read (`Cannot read schema`), or a schema file (input or `$ref` target) is not valid JSON (`Cannot parse schema`). |
| `SG1002` | error | A `$ref` cannot be resolved: referenced file missing or unreadable, invalid percent-encoding (`Invalid reference`), a fragment that does not start with `/`, a pointer that does not exist (`Cannot resolve reference`), or an alias chain that loops (`Circular alias reference`). |
| `SG1003` | warning | The document root is neither an object nor an enum (`Root is not an object or enum`), so no root type is generated. |
| `SG1003` | info | Same code, but the root only holds `$defs`/`definitions` (`Root only holds definitions; no root type generated`). This is the normal shape of a shared-types file; object and supported enum definitions are still generated. |
| `SG1004` | error | `allOf` (or a `$ref` inside it) refers back to itself. |
| `SG2001` | warning | A union Structogen cannot represent: `oneOf`/`anyOf` other than "X or null", or a `type` array that does not contain exactly one non-null string entry. The core falls back to `any` for unsupported property unions. |
| `SG2002` | warning | Two types got the same name; the later one received a numeric suffix (`Money2`). Add distinct `title`s or `$defs` names. |
| `SG2003` | info | A keyword Structogen ignores: `patternProperties`, `if`, `then`, `else`, `not`, `dependentSchemas`, `dependentRequired`, `propertyNames`, `unevaluatedProperties`, `contains`; also a schema-valued `additionalProperties` next to `properties` (`Ignored additionalProperties alongside properties`). |
| `SG2004` | warning | An `enum` whose non-null values are not all strings or all finite numbers, or that has no non-null values (`Unsupported mixed enum`). Where it is used as a property type, the property becomes `any`. |
| `SG2005` | warning | Two enum values produce the same member identifier after naming and escaping; later ones get a numeric suffix. |
| `SG2006` | warning | Two properties of one type produce the same identifier (for example `first-name` and `firstName` with camel naming); later ones get a numeric suffix. |

## Template sets and rendering (SG3xxx)

| Code | Severity | Meaning and fix |
| --- | --- | --- |
| `SG3001` | error | A template failed to render: syntax error, unknown filter (filters are strict), an exception inside a filter, or an unexpected error. The location identifies the set and failing template, output path, condition or project `header`. Line and column are included when available. |
| `SG3002` | error | The `extends` chain loops, for example `a -> b -> a`. |
| `SG3003` | error | An output `path` rendered to an empty string, an absolute path, or a path that leaves the output directory (`..`). |
| `SG3004` | error | Two outputs (possibly from different targets) render to the same final path. The message names both. |
| `SG3005` | warning | `template-set.json` contains a key Structogen does not know. The file is still used. |
| `SG3006` | error | `template-set.json` is invalid: not JSON, not an object, a known field with the wrong type or value (`Invalid manifest field newline`), or an `outputs` entry whose `template` file does not exist in the resolved set (`Output template not found: <name>`). |
| `SG3007` | error | The template set does not exist in any layer: a `targets` entry names an unknown set, `extends` names an unknown set, or `templates show`/`eject` got an unknown name. |
| `SG3008` | warning | The resolved set has no `outputs`; nothing will be generated for targets that use it. |
| `SG3009` | error | `templates eject` was asked for a template name the set does not contain. |

## Project file and run planning (SG4xxx)

| Code | Severity | Meaning and fix |
| --- | --- | --- |
| `SG4001` | warning | Unknown key at the top level of `structogen.json` or inside a target. The key is ignored. |
| `SG4002` | error | The project file cannot be read, is not valid JSON, is not an object, lacks `schemas` or `targets`, or a field has the wrong type. |
| `SG4003` | warning | A plain schema path does not exist (`Schema file not found`) or a glob has no matches after exclusions (`Glob matches no schema files`). |
| `SG4004` | error | `-t/--target` (or the request) names a target the project does not define. |
| `SG4005` | error | No project file and no schema files, or no project file and no targets, were given. The CLI normally stops earlier with exit code 2 and its own message. |

## Plugins (SG5xxx)

| Code | Severity | Meaning and fix |
| --- | --- | --- |
| `SG5001` | error | The plugin module loaded but does not export a valid `StructogenPlugin` as `default`, `default.plugin` or named `plugin`. See [plugins.md](plugins.md). |
| `SG5002` | error / warning | The plugin cannot be resolved or imported. **Error** for a plugin listed in the project's `plugins`; **warning** for an automatically discovered plugin. For discovered plugins every load problem, including an invalid shape, is reported as `SG5002` warning. |
| `SG5003` | warning | A plugin's `initialize` function threw. The plugin stays registered. |
