# Writing and loading plugins

A plugin is an ES module (or CommonJS package) that exports a `StructogenPlugin` as its default, as `default.plugin` (for example a CommonJS wrapper), or as a named `plugin` export. A plugin can:

- contribute **template sets** (folders with `template-set.json` and `.liquid` files), and
- contribute **Liquid filters** available in every template set,
- run an `initialize` hook on first generation, preview or template inspection per engine.

The six built-in generators are plugins of exactly this kind (for example `packages/generators/structogen-generator-csharp/src/index.ts`).

## The plugin object

```ts
interface StructogenPlugin {
  name: string;                                    // required, non-empty
  templateSets?: Array<{ name: string; dir: string }>;   // dir: absolute path of the set folder
  filters?: Record<string, (...args: any[]) => unknown>;
  initialize?(context: { logger: PluginLogger; version: string }): void | Promise<void>;
}
interface PluginLogger { info(m: string): void; warn(m: string): void; error(m: string): void }
```

The loader checks the shape at runtime: `name` must be a non-empty string; `templateSets` an array of `{ name: string, dir: string }`; `filters` an object whose values are all functions; `initialize` a function. A module with no valid candidate produces `SG5001` when explicitly listed.

- Supply an **absolute** path to an existing folder for `dir`. The loader checks only that it is a string; the template resolver checks the directory when looking up the set. In an ES module use `fileURLToPath(new URL('./templates/demo', import.meta.url))`.
- `name` of a template set is what users put in `targets` (or `templateSet`). The `name` field in its `template-set.json` is ignored; the set name always comes from here.
- `filters` are registered for every set, after the built-in filters, so a plugin filter with a built-in's name **replaces** it. Filters receive the Liquid value as the first argument and filter arguments after it.
- `initialize` receives the engine version (`structogen.version`) and a logger. The CLI supplies no logger sinks, so logger calls are silent there. If `initialize` throws, the engine reports warning `SG5003` and keeps the plugin registered.

## Minimal example

```
my-plugin/
  package.json
  index.js
  templates/demo/template-set.json
  templates/demo/type.liquid
```

`package.json`:

```json
{ "name": "structogen-generator-demo", "version": "1.0.0", "type": "module", "main": "index.js" }
```

`index.js`:

```js
import { fileURLToPath } from 'node:url';

export default {
  name: 'structogen-generator-demo',
  templateSets: [
    { name: 'demo', dir: fileURLToPath(new URL('./templates/demo', import.meta.url)) },
  ],
  filters: {
    shout: (value) => String(value).toUpperCase(),
  },
};
```

`templates/demo/template-set.json`:

```json
{
  "name": "demo",
  "fileExtension": ".txt",
  "outputs": [
    { "template": "type", "for": "type", "path": "{{ type.names.file }}{{ set.fileExtension }}" }
  ]
}
```

`templates/demo/type.liquid`:

```
{{ type.name | shout }} ({{ type.kind }})
{% for p in type.properties %}- {{ p.name | shout }}: {{ p.type }}
{% endfor %}
```

Copy the shop fixture’s `schemas/` folder into your scratch project, then save this `structogen.json` next to `my-plugin/`:

```json
{
  "schemas": ["schemas/customer.schema.json"],
  "plugins": ["./my-plugin"],
  "targets": { "demo": {} }
}
```

Run (real output, shop fixture schema):

```
$ structogen plugins list
structogen-generator-demo  project  demo
@xpleria/structogen-generator-csharp  builtin  csharp
@xpleria/structogen-generator-typescript  builtin  typescript
@xpleria/structogen-generator-javascript  builtin  javascript
@xpleria/structogen-generator-python  builtin  python
@xpleria/structogen-generator-java  builtin  java
@xpleria/structogen-generator-cpp  builtin  cpp
$ structogen generate -v
demo: 3 file(s) written
  generated/demo/Customer.txt
  generated/demo/CustomerAddress.txt
  generated/demo/CustomerTier.txt
$ cat generated/demo/Customer.txt
CUSTOMER (object)
- ID: integer
- NAME: string
- EMAIL: string
- ADDRESS: CustomerAddress
- TIER: CustomerTier
- ACTIVE: boolean
- MANAGER: Customer
```

A plugin that only ships template sets needs only `name` and `templateSets`. For a package published to npm, list `templates` in `files` so the folders are published.

## How plugins are found

The CLI commands that open an engine (`generate`, `validate`, `templates` and `plugins`) and the desktop engine use the same search order. `init`, `--help` and `--version` do not load plugins.

1. **Explicit list.** If the project file has `plugins`, exactly those specifiers are loaded, in order, each resolved with Node's `require.resolve` from the project directory. Relative paths (`./my-plugin`), package names and absolute paths work; the specifier must resolve to a module whose package `main`/`exports` is loadable. Any failure is an **error**: `SG5002` (cannot resolve/import) or `SG5001` (no valid plugin export). Discovery is **not** performed, even for `"plugins": []`.
2. **Discovery** (no `plugins` key). In this order:
   1. `<project dir>/node_modules/structogen-generator-*` and `<project dir>/node_modules/@<scope>/structogen-generator-*`, in sorted `node_modules` entry order; scoped packages are sorted within each scope. Origin `project`.
   2. Every sub-folder of `~/.structogen/plugins` (sorted). Origin `user`. Each folder is loaded as a module, so it needs a `package.json` with `main` or an `index.js`.
   Without a project file, discovery uses the CLI working directory or the desktop engine’s base directory (the home directory by default). Load problems here are downgraded to **warnings** (`SG5002`, even for an invalid shape) and the plugin is skipped.
3. **Built-ins.** `csharp`, `typescript`, `javascript`, `python`, `java`, `cpp` are always registered last, origin `builtin`.

The loader uses the first candidate that passes the shape check: `default`, `default.plugin`, then named export `plugin`.

`structogen plugins list` prints `name  origin  sets` in registration order. The desktop app's main process builds its engine the same way (`packages/desktop/electron/engine-factory.ts`: project/discovered plugins first, then built-ins) and exposes the list over IPC (`plugins:list`).

## Precedence

Registration order is: project/user plugins (explicit order, or discovery order above), then built-ins. Earlier means higher precedence:

| Thing | Rule |
| --- | --- |
| Template set with the same name from two plugins | The earlier plugin's set is used. A plugin can therefore replace a built-in set, for example by also providing `csharp`. |
| Filter with the same name from two plugins | The earlier plugin's filter wins. |
| Plugin filter vs built-in filter (`pascal_case`, `type`, ...) | The plugin filter wins; it replaces the built-in everywhere, including in the built-in sets. The replacement applies wherever that filter is invoked in an output template, output path, condition or project header. |
| Plugin set vs user/project template folders | Folders win; they override or extend files of the plugin's set. See [template-authoring.md](template-authoring.md#layers-and-precedence). |

Filters are global: a plugin filter is visible to every set, not only the plugin's own.

## Errors

| Code | When |
| --- | --- |
| `SG5001` | The module loaded but does not export a valid plugin. |
| `SG5002` | The specifier cannot be resolved, or importing it threw. Warning when discovered, error when listed. Errors for invalid discovered exports also use `SG5002`. |
| `SG5003` | `initialize` threw (warning). |

For the commands below, use project files that contain `"schemas": []`, `"targets": {}` and an explicit `plugins` list with `"./nowhere"` or `"./badplug"`, respectively. Leave `nowhere` absent and put `module.exports = {};` in `badplug/index.js`. Both commands exit 1.

```
$ structogen plugins list -p p-missing.json
SG5002 ./nowhere Cannot resolve plugin './nowhere' from C:/proj: Cannot find module './nowhere'
Require stack:
- C:/proj/noop.js
$ structogen plugins list -p p-badshape.json
SG5001 ./badplug Plugin './badplug' must export a StructogenPlugin ({ name, templateSets?, filters?, initialize? }) as default or as 'plugin'
```

An explicit plugin resolution, import or export error stops the affected CLI command with exit code 1. In the desktop app those load diagnostics are logged by the main process; the engine still registers the plugins that loaded and the built-ins. An `initialize` exception does not unregister a plugin; generation and preview report the warning and continue.
