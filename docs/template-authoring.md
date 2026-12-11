# Template authoring guide

Every generated output file is rendered from a [Liquid](https://liquidjs.com) template (LiquidJS 10). The built-in languages are template sets like any other: you can read them, override single files, eject them, extend them, or write a new set from scratch. The output examples use the CLI and scratch copies of the [shop fixture](../test/fixtures/shop/).

Contents: [Template sets](#template-sets) - [template-set.json](#template-setjson) - [Layers and precedence](#layers-and-precedence) - [Render context](#render-context) - [Filters](#filters) - [Partials](#partials-and-includes) - [Type mapping and naming](#type-mapping-and-naming) - [Whitespace](#whitespace-control-and-liquid-pitfalls) - [Worked example: override a header](#worked-example-override-the-c-header) - [Worked example: a new set](#worked-example-a-new-set-markdown-docs)

## Template sets

Project and user sets are named after their folders. A plugin supplies the set name separately.

```
templates/csharp/
  template-set.json          manifest (optional for a pure override, see below)
  class.liquid               a template; referenced from "outputs"
  enum.liquid
  header.liquid              a template used via {% include 'header' %}
  partials/
    property.liquid          sub-folders are allowed; the name is the path: 'partials/property'
```

- Every file ending in `.liquid`, at any depth, is a template. Its **name** is the path relative to the set folder without `.liquid`, with `/` separators (`partials/doc-comment`).
- CRLF line endings in templates are normalized to LF when loaded.
- A template is only rendered to a file if it is listed in `outputs`. Other templates exist for `include`/`render`.
- The built-in sets live in `packages/generators/structogen-generator-<lang>/templates/<lang>/`. You can inspect any template with `structogen templates show <set> [template]`.

Built-in sets:

| Set | Language | Outputs (file per...) | Options and defaults |
| --- | --- | --- | --- |
| `csharp` | C# (`.cs`) | `class` per object, `enum` per enum | `namespace` (`Generated`), `nullableReferenceTypes` (`true`), `optionalAsNullable` (`true`) |
| `typescript` | TypeScript (`.ts`) | `interface` per object, `enum` per enum, one `index` | `enumStyle` (`union`), `importExtension` (`.js`), `optionalAsNullable` (`false`) |
| `javascript` | ES modules + JSDoc (`.js`) | `class` per object, `enum` per enum, one `index` | `importExtension` (`.js`) |
| `python` | Python (`.py`) | `class` per object, `enum` per enum, one `init` (`__init__.py`) | `optionalAsNullable` (`true`) |
| `java` | Java (`.java`) | `class` per object, `enum` per enum, in a folder from `package` | `package` (`generated`), `jackson` (`false`) |
| `cpp` | C++ (`.hpp`) | `struct` per object, `enum` per enum | `namespace` (`generated`), `optionalAsNullable` (`true`) |

(Run `structogen templates show <set>` for the authoritative list; the generator READMEs describe each option's effect.)

## template-set.json

All fields are optional. Unknown keys give warning `SG3005`; a known key with a wrong type or value gives error `SG3006` (`Invalid manifest field <key>`); a file that is not a JSON object gives `SG3006` as well.

| Field | Type | Default | Meaning |
| --- | --- | --- | --- |
| `name` | string | folder name | Ignored: the effective name is always the folder name (or the plugin's `templateSets[].name`). |
| `displayName` | string | the name | Shown in `templates show` and the desktop app; available as `set.displayName`. |
| `extends` | string or null | none | Name of another set to inherit from. Use `null` to cancel an inherited `extends`. See [extends](#extends). |
| `fileExtension` | string | `""` | Available as `set.fileExtension` (include the dot: `".cs"`). Not appended automatically; use it in `outputs[].path`. |
| `newline` | `"lf"` or `"crlf"` | `"lf"` | Line endings of every written file. |
| `options` | object | `{}` | Default values for the set's options. Target `options` in `structogen.json` override them; an output's `options` override both. Exposed as `options`. |
| `naming` | object | all `"preserve"` | Case style per kind: `type`, `property`, `enumMember`, `file`. Values: `pascal`, `camel`, `snake`, `kebab`, `constant`, `preserve`. |
| `reservedWords` | string[] | `[]` | Words the `identifier` filter and property/enum naming escape. |
| `escapeIdentifier` | string | `"_{{ name }}"` | Liquid expression for escaping a reserved word; `name` is the word (C# uses `@{{ name }}`). |
| `typeMap` | object (string to string) | `{}` | Primitive type names. See [type mapping](#type-mapping-and-naming). |
| `typeExpressions` | object | `named: "{{ name }}"` | Templates for composite types: keys `named`, `array`, `map`, `nullable`. |
| `outputs` | array | `[]` | Which files to generate. See below. |
| `outputsMode` | `"replace"` or `"append"` | `"replace"` | How `outputs` combines with the lower layer. See [merging](#how-manifests-merge). |

There is no field for partials; any `.liquid` file in the folder can be included (see [Partials](#partials-and-includes)). A set with no `outputs` after merging gives warning `SG3008` and generates nothing.

### outputs

Each entry describes one file per matching item:

| Field | Type | Meaning |
| --- | --- | --- |
| `template` | string | Template name (see above). It must exist in the resolved set, otherwise `SG3006` (`Output template not found`). |
| `for` | string | `object`: one file per object type. `enum`: one per enum. `type`: one per type (object or enum). `schema`: one per selected input schema that defines at least one type; files reached only through a `$ref` are not included in this scope. `once`: a single file per target. |
| `path` | string | A Liquid template giving the file path relative to the target's output directory. Rendered with the same context as the template. Must be non-empty, relative, and stay inside the output directory (`SG3003`). Duplicate paths are `SG3004`. |
| `when` | string (optional) | A Liquid *expression* (what you would write after `{% if`). The file is skipped when it is false. Evaluated with the same context. |
| `options` | object (optional) | Option overrides for this output only, merged over the target options. |

Example (the built-in `csharp` set):

```json
"outputs": [
  { "template": "class", "for": "object", "path": "{{ type.names.file }}{{ set.fileExtension }}" },
  { "template": "enum",  "for": "enum",   "path": "{{ type.names.file }}{{ set.fileExtension }}" }
]
```

What the `for` scope puts in the context:

| `for` | `type` | `types` | `schema.source` / `schema.rootType` |
| --- | --- | --- | --- |
| `object`, `enum`, `type` | the current type | all types (all schemas) | source file of the type / name of that file's root type (`""` if none) |
| `schema` | undefined | types defined in that schema file | that file / its root type |
| `once` | undefined | all types | `""` / `""` |

`when` example: copy the shop fixture, set `"outputDir": "out"` and replace the targets with `"targets": { "ws": {} }` in `structogen.json`. Save this manifest at `templates/ws/template-set.json` and use the [`dump.liquid` template below](#dump-of-the-shop-order-type).

```json
{
  "extends": "csharp",
  "outputs": [
    { "template": "dump", "for": "type", "when": "type.kind == 'enum'", "path": "enums/{{ type.names.file }}.txt" },
    { "template": "dump", "for": "object", "options": { "namespace": "Per.Output" },
      "when": "type.isRoot", "path": "roots/{{ type.names.file }}.txt" }
  ]
}
```
```
$ structogen generate -v
SG1003 C:/proj/schemas/common.schema.json Root only holds definitions; no root type generated
ws: 4 file(s) written
  out/ws/enums/CustomerTier.txt
  out/ws/enums/OrderStatus.txt
  out/ws/roots/Customer.txt
  out/ws/roots/Order.txt
```

The renderer removes trailing newlines and the spaces or tabs on trailing blank lines, but preserves spaces on the last non-blank line. It adds one final newline to nonempty content and uses the set’s `newline` setting.

## Layers and precedence

A set name is looked up in these layers, highest first:

| Layer | Where | Shown as |
| --- | --- | --- |
| project | each folder of `templateDirs` (default `templates/`) relative to the project file, folder `<dir>/<set>/`; earlier `templateDirs` entries win | `project` |
| user | `~/.structogen/templates/<set>/` | `user` |
| plugin | template sets registered by plugins, in plugin order; the six built-ins are plugins | `plugin` |

`structogen templates list` shows which layers contain each set (`csharp  project, plugin`); `structogen templates show <set>` shows the layer each file comes from.

### Per-file override

Layers are merged **file by file**. Create `templates/csharp/header.liquid` in your project and only the header changes; every other file still comes from the built-in set, including future changes to it. Same for `partials/...`. A file with the same name in a higher layer replaces the lower one. Files with new names are added.

The manifest is merged too, field by field (below). A folder without `template-set.json` is fine when a lower layer has one.

A project folder whose name matches no lower layer is a brand-new set. It needs a `template-set.json` with `outputs` (or an `extends`) to generate anything.

### How manifests merge

Merging happens between layers of the same set name, then again for `extends`; in both cases the more specific manifest is laid over the less specific one:

| Field | Rule |
| --- | --- |
| scalar fields (`displayName`, `fileExtension`, `newline`, `escapeIdentifier`, `extends`, ...) | the higher layer’s value replaces the lower one when supplied |
| `options`, `naming`, `typeMap`, `typeExpressions` | shallow merge by key; the higher layer wins per key |
| `reservedWords` | union (duplicates removed) |
| `outputs` | **replaced** when the higher layer lists `outputs` without `outputsMode` (or with `"replace"`): the lower list is discarded entirely. With `"outputsMode": "append"` the higher entries are added to the lower list; an entry with the same `template` **and** the same `for` replaces the lower entry in place. |

Consequence: if you eject a *single file* (no manifest), outputs stay inherited. If you write a project `template-set.json` that has `outputs` and nothing else says otherwise, you have replaced the built-in output list: new files you do not list are not generated. Run on the shop fixture with `{ "outputs": [ { "template": "class", "for": "object", "path": "Models/{{ type.names.file }}.cs" } ] }` in `templates/csharp/template-set.json`, only object files were generated. Enum files from earlier runs are not deleted. With

```json
{
  "outputsMode": "append",
  "outputs": [
    { "template": "summary", "for": "once", "path": "TYPES.txt" },
    { "template": "class", "for": "object", "path": "Models/{{ type.names.file }}.cs" }
  ]
}
```

the built-in `enum` output stays, the `class` output uses the new path, and `TYPES.txt` is added. Save `{{ types | size }}` as `templates/csharp/summary.liquid`, then run:

```
$ structogen generate -v -t csharp
SG1003 C:/proj/schemas/common.schema.json Root only holds definitions; no root type generated
csharp: 9 file(s) written
  generated/csharp/Models/Money.cs
  generated/csharp/Models/TreeNode.cs
  generated/csharp/Models/Customer.cs
  generated/csharp/Models/CustomerAddress.cs
  generated/csharp/Models/Order.cs
  generated/csharp/Models/OrderLinesItem.cs
  generated/csharp/CustomerTier.cs
  generated/csharp/OrderStatus.cs
  generated/csharp/TYPES.txt
```

A manifest that only sets options, such as `{ "options": { "namespace": "Acme.Lab" } }`, changes the default for that set everywhere in the project (the target `options` still win).

### extends

`"extends": "csharp"` makes a set inherit the named set (looked up through all layers, so it can be a built-in, a plugin set, or another of your sets). The child's manifest is laid over the parent's by the rules above, and the child's templates replace parent templates of the same name. `extends` chains (a extends b extends c) are followed; a loop is `SG3002`; an unknown parent is `SG3007`. Note `templates show` prints `Extends: (none)` for the resolved set, because the merged manifest no longer carries `extends`.

For example, add `"mycs": {}` to `targets`, and save `{ "extends": "csharp", "displayName": "My C#", "fileExtension": ".g.cs", "naming": { "file": "kebab" } }` as `templates/mycs/template-set.json`:

```
$ structogen generate -v -t mycs
SG1003 C:/proj/schemas/common.schema.json Root only holds definitions; no root type generated
mycs: 8 file(s) written
  generated/mycs/money.g.cs
  generated/mycs/tree-node.g.cs
  generated/mycs/customer.g.cs
  generated/mycs/customer-address.g.cs
  generated/mycs/order.g.cs
  generated/mycs/order-lines-item.g.cs
  generated/mycs/customer-tier.g.cs
  generated/mycs/order-status.g.cs
```

### User layer

Put the same folder structure into `~/.structogen/templates/<set>/` to apply overrides in every project of that user, with or without a project file. For example, a user-layer `typescript/header.liquid` containing `// User layer` made `templates list` show `typescript  user, plugin` and generated TypeScript files start with `// User layer`. The project layer still wins over the user layer.

### Eject

`structogen templates eject <set> [template...]` copies the resolved files into the first `templateDirs` folder (or `--to <dir>`), without overwriting unless `--force`.

- Named templates: only those files are written. Use this for a small override; everything else keeps following the built-in set.
- No names: all templates and a `template-set.json` (the merged manifest minus `extends`) are written. The copied files and manifest take precedence locally. This is still a layered set: new files and unoverridden manifest keys in lower layers may still be inherited.

```
$ structogen templates eject csharp header partials/doc-comment
Written: C:\proj\templates\csharp\header.liquid
Written: C:\proj\templates\csharp\partials\doc-comment.liquid
Ejected files in a project template directory override built-ins.
```

The desktop app's Templates screen uses the same engine calls: eject, and saving or reverting a template writes to or deletes `<first templateDirs entry>/<set>/<template>.liquid`. With `templateDirs: []` these desktop operations have no destination.

## Render context

Every template receives these variables.

| Variable | Type | Meaning | Example (shop fixture, `csharp`) |
| --- | --- | --- | --- |
| `structogen.version` | string | Structogen version | `"0.1.0"` |
| `set.name` | string | effective set name (the target's `templateSet`) | `"csharp"` |
| `set.displayName` | string | `displayName` or name | `"C#"` |
| `set.fileExtension` | string | manifest `fileExtension` | `".cs"` |
| `options` | object | defaults < target `options` < output `options` | `{"namespace":"Shop.Models","nullableReferenceTypes":true,"optionalAsNullable":true}` |
| `target.name` | string | target name from the project | `"csharp"` |
| `target.outputDir` | string | target output folder, relative to the project where possible | `"generated/csharp"` |
| `schema.source` | string | schema path relative to the project where possible (`""` for `once`) | `"schemas/order.schema.json"` |
| `schema.rootType` | string | name of that schema file's root type, or `""` | `"Order"` |
| `type` | TypeView or undefined | current type; **undefined for `once` and `schema` outputs** | see below |
| `types` | TypeView[] | all types in scope (see the `for` table), in parser order including followed references | 8 items |
| `header` | string | the project `header`, already rendered (`""` if not set) | `"Generated by Structogen 0.1.0. Do not edit."` |

The engine supplies plain data and no timestamps. Paths use `/` separators and are expressed relative to the project directory (or the working directory for CLI runs without a project). On Windows, keep schemas and output directories on the same drive as that base directory. User-supplied values and plugin filters can affect reproducibility.

The project `header` is itself rendered with the base options and types, with `type` undefined and `schema.source`, `schema.rootType`, and `header` empty. It is rendered once per target.

### TypeView

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | model name before manifest naming: derived from the root title or filename, a definition key, or a synthesized path; collisions get suffixes |
| `kind` | `"object"` or `"enum"` | |
| `description` | string, optional | schema `description` |
| `isRoot` | boolean | the schema file's root type |
| `source` | string | path of the defining schema, relative to the project where possible (`"schemas/order.schema.json"`) |
| `pointer` | string | JSON pointer inside it (`""` for the root) |
| `names` | object | `type` (per `naming.type`), `file` (per `naming.file`), and `pascal`, `camel`, `snake`, `kebab`, `constant` forms. Order: `{"type":"OrderStatus","file":"OrderStatus","pascal":"OrderStatus","camel":"orderStatus","snake":"order_status","kebab":"order-status","constant":"ORDER_STATUS"}` |
| `properties` | PropertyView[] | object types; empty for enums |
| `values` | EnumValueView[] | enums; empty for objects |
| `imports` | string[] | cased names of other types referenced by properties, sorted, no self |
| `references` | `{name, file, kind}[]` | same set with each type's file name and kind: `{"name":"OrderStatus","file":"OrderStatus","kind":"enum"}` |

### PropertyView

| Field | Type | Meaning |
| --- | --- | --- |
| `name` | string | JSON property name, verbatim (`shippedAt`) |
| `identifier` | string | `name` cased per `naming.property`, escaped if reserved, made unique within the type |
| `type` | string | full type expression including nullable wrapping (`DateTimeOffset?`) |
| `baseType` | string | type expression without nullable wrapping (`DateTimeOffset`) |
| `typeRef` | object | structured type: `{"kind":"primitive","name":"string","format":"date-time"}`, `{"kind":"named","name":"OrderStatus"}`, `{"kind":"array","items":...}`, `{"kind":"map","values":...}`. Primitive names: `string`, `integer`, `number`, `boolean`, `any`. |
| `required` | boolean | listed in `required` |
| `nullable` | boolean | the parser recognized a nullable schema shape; making an optional property’s `type` nullable does not change this boolean |
| `isArray`, `isMap`, `isNamed` | boolean | shape of `typeRef` |
| `description` | string, optional | |
| `default` | any, optional | schema default |
| `defaultEnumMember` | string, optional | identifier of the matching member when `default` is a value of a referenced enum |
| `deprecated` | boolean | |
| `format` | string, optional | format of a primitive |
| `constraints` | object, optional | any of `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `minLength`, `maxLength`, `pattern`, `minItems`, `maxItems` |

`type` is wrapped with `typeExpressions.nullable` when the schema property is nullable, or when the option `optionalAsNullable` is true and the property is not `required`. The option is read per output (`options.optionalAsNullable === true`).

### EnumValueView

`{"value":"pending","identifier":"Pending","isString":true}`. Number enums: `{"value":1,"identifier":"Value1","isString":false}`. The identifier is `naming.enumMember` applied to the value; a first word starting with a digit gets a `Value` prefix before casing, an empty string becomes `Empty`, and other values with no alphanumeric words become `Value`; reserved words are escaped and collisions get a numeric suffix (`SG2005`).

### Dump of the shop `Order` type

Save this as `templates/ws/dump.liquid` for the [`when` example](#outputs):

```liquid
name={{ type.name }} kind={{ type.kind }} isRoot={{ type.isRoot }} description={{ type.description | json }}
source={{ type.source }} pointer={{ type.pointer | json }}
imports={{ type.imports | json }}
{% for p in type.properties -%}
{% if p.name == 'lines' or p.name == 'shippedAt' or p.name == 'attributes' -%}
{{ p | json }}
{% endif -%}
{% endfor -%}
options={{ options | json }}
target={{ target | json }}
schema={{ schema | json }}
set={{ set | json }}
```

`out/ws/roots/Order.txt` contains:

```
name=Order kind=object isRoot=true description="A customer order."
source=schemas/order.schema.json pointer=""
imports=["Customer","Money","OrderLinesItem","OrderStatus"]
{"name":"lines","identifier":"Lines","type":"List<OrderLinesItem>","baseType":"List<OrderLinesItem>","typeRef":{"kind":"array","items":{"kind":"named","name":"OrderLinesItem"}},"required":true,"nullable":false,"isArray":true,"isMap":false,"isNamed":false,"deprecated":false,"constraints":{"minItems":1}}
{"name":"shippedAt","identifier":"ShippedAt","type":"DateTimeOffset?","baseType":"DateTimeOffset","typeRef":{"kind":"primitive","name":"string","format":"date-time"},"required":false,"nullable":true,"isArray":false,"isMap":false,"isNamed":false,"deprecated":false,"format":"date-time"}
{"name":"attributes","identifier":"Attributes","type":"Dictionary<string, string>?","baseType":"Dictionary<string, string>","typeRef":{"kind":"map","values":{"kind":"primitive","name":"string"}},"required":false,"nullable":false,"isArray":false,"isMap":true,"isNamed":false,"deprecated":false}
options={"namespace":"Per.Output","nullableReferenceTypes":true,"optionalAsNullable":true}
target={"name":"ws","outputDir":"out/ws"}
schema={"source":"schemas/order.schema.json","rootType":"Order"}
set={"name":"ws","displayName":"C#","fileExtension":".cs"}
```

Variables that do not exist render as empty and do not fail (`strictVariables` is off), so a typo such as `{{ type.nmae }}` produces nothing. Unknown *filters* do fail (`SG3001`).

## Filters

All Liquid standard filters (`upcase`, `replace`, `join`, `where`, `first`, `size`, `default`, `append`, ...) are available. Structogen adds these. They are bound to the current set's manifest (`naming`, `typeMap`, `reservedWords`, ...).

In the table, `x` is the input value. The examples were rendered in the `csharp` set.

| Filter | Usage | Result |
| --- | --- | --- |
| `pascal_case` | `x \| pascal_case` | `'user id'` gives `UserId`; `'HTTPServer'` gives `HttpServer`; `'IOStream'` gives `IOStream`; `'2fa-code'` gives `_2FaCode` |
| `camel_case` | `x \| camel_case` | `'first-name'` gives `firstName` |
| `snake_case` | `x \| snake_case` | `'IOStream'` gives `io_stream` |
| `kebab_case` | `x \| kebab_case` | `'order status'` gives `order-status` |
| `constant_case` | `x \| constant_case` | `'order status'` gives `ORDER_STATUS` |
| `type` | `typeRef \| type` | Renders a `typeRef` with this set's `typeMap`/`typeExpressions`: `p.typeRef \| type` gives `List<OrderLinesItem>` |
| `identifier` | `x \| identifier` | The name, escaped with `escapeIdentifier` if it is in `reservedWords`: `'class' \| identifier` gives `@class`, `'Class'` stays `Class` |
| `indent` | `x \| indent: n` | Prefixes every non-blank line with `n` spaces (default 4); blank and whitespace-only lines are left unchanged |
| `comment` | `x \| comment: prefix` | Prefixes every line with `prefix` and strips trailing spaces from each line; empty or null input gives an empty string. `"l1\nl2" \| comment: '# '` gives `# l1` and `# l2` |
| `quote` | `x \| quote` | Strings as JSON string literals, other values via `String()`: `'a'` gives `"a"`, `3` gives `3`, `true` gives `true` |
| `json` | `x \| json` | `JSON.stringify(x)` |

`indent: 2` on `"l1\nl2\n\nl4"` gives `  l1`, `  l2`, an empty line, `  l4`.

Case conversion splits words at characters other than ASCII letters and digits, lower-to-upper changes, acronym boundaries (`HTTPServer` is `HTTP` + `Server`) and letter/digit changes. When capitalising, an all-capital word of exactly two letters stays as is (`IO`); longer words are lower-cased after the first letter (`Http`). A case filter prefixes a leading digit with `_`; the `preserve` naming mode does not change it.

Plugin filters (see [plugins.md](plugins.md)) are registered after these and replace a built-in of the same name. Calling an undefined filter is error `SG3001`.

## Partials and includes

Templates can pull in other templates of the same resolved set by name, without `.liquid`:

```liquid
{% include 'header' -%}
{% include 'partials/doc-comment', pad: '    ', description: p.description -%}
```

Scope rules:

- `{% include 'x' %}` shares the caller's variables: everything in the render context and everything you `assign`ed or `capture`d earlier. Extra `name: value` arguments are added. The built-in sets use `include` for their partials.
- `{% render 'x' %}` runs in an **isolated scope**: it sees only the arguments you pass. Pass the variables the partial needs as arguments.
- Included and rendered templates may themselves be overridden per file in a higher layer (`partials/property.liquid` in your project replaces the built-in one for all callers).

For example, put `{{ set.name }}/{{ local }}/{{ extra }}` in `q.liquid` in a set named `probe` and render this template:

```liquid
{% assign local = 'L' -%}
include: {% include 'q', extra: 'E' %}
render: {% render 'q', extra: 'E' %}
```

```text
include: probe/L/E
render: //E
```

The built-in C# `class` template shows the pattern:

```liquid
{% include 'header' -%}
{% capture body -%}
{% for p in type.properties -%}
{% include 'partials/property' -%}
{% endfor -%}
{% endcapture -%}
#nullable {% if options.nullableReferenceTypes %}enable{% else %}disable{% endif %}

{% include 'partials/usings' -%}
namespace {{ options.namespace }};

{% include 'partials/doc-comment', pad: '', description: type.description -%}
public class {{ type.names.type }}
{
{{ body -}}
}
```

## Type mapping and naming

The manifest decides how schema types become language types; templates just print `{{ p.type }}`.

**Primitives** (`typeMap`): the key is the primitive name (`string`, `integer`, `number`, `boolean`, `any`), optionally with a format as `string:date-time`. Lookup order: `name:format`, then `name`, then the raw primitive name.

**Composites** (`typeExpressions`) are Liquid snippets:

| Key | Variables | Default |
| --- | --- | --- |
| `named` | `name` (already cased per `naming.type`) | `{{ name }}` |
| `array` | `items` (the element type string) | `<items>[]` |
| `map` | `values` | `Record<string, <values>>` |
| `nullable` | `type` | the type unchanged |

The markdown set below uses `"array": "list of {{ items }}"`, giving `list of OrderLinesItem`.

**Naming** (`naming`): `type` for type names (also used inside `named`), `property` for `PropertyView.identifier`, `enumMember` for enum identifiers, `file` for `names.file`. `names.pascal`/`camel`/... are always available regardless of settings.

**Reserved words**: `reservedWords` plus `escapeIdentifier`. A property named `class` with naming `pascal` becomes `Class` (no escape needed). The escape applies to the identifier after casing, and to the `identifier` filter.

## Whitespace control and Liquid pitfalls

The engine is configured with `greedy: false`, `strictFilters: true`, `strictVariables: false`, `jsTruthy: false`. What that means in practice (each point below was checked by rendering a probe template; the probe and its output are shown):

```liquid
A:[{% if true %}
x
{% endif %}]
B:[{%- if true -%}
x
{%- endif -%}]
C:[
  {%- if true %}
x
  {%- endif %}
]
D:[{% if true -%}
x
{% endif -%}
]
```

Output:

```text
A:[
x
]
B:[x
]
C:[

x

]
D:[x
]
```

So with `greedy: false`:

- `-%}` removes the spaces/tabs after the tag **and one newline**, not all following whitespace.
- `{%-` removes spaces/tabs before the tag but **not** the preceding newline. Case B shows the result: the newline before `{%- endif` survives. Do not expect `{%-` to join lines.
- To remove a standalone tag line, put `{% tag -%}` at the start of the line (case D). If the tag is indented, a left trim can also remove the indentation.
- For loops, put `-%}` on both `for` and `endfor`:

```liquid
E:
{% for n in (1..2) -%}
item {{ n }}
{% endfor -%}
end
F:
{% for n in (1..2) %}
item {{ n }}
{% endfor %}
end
```
```text
E:
item 1
item 2
end
F:

item 1

item 2

end
```

- **Empty string is truthy** (`jsTruthy: false` gives Liquid semantics: only `nil`/`false` are falsy). `{% assign v = '' %}{% if v %}` takes the true branch. Use `!= blank` to test for "has text":

```liquid
{% assign v = '' -%}
[{% if v %}truthy{% else %}falsy{% endif %}] [{% if v != blank %}not blank{% else %}blank{% endif %}]
```

```text
[truthy] [blank]
```

  This matters for `type.description`, `header`, `options.package`, and anything optional.
- **`and`/`or` have no precedence; they evaluate right to left.** `{% if false and false or true %}yes{% else %}no{% endif %}` printed `no` (it is `false and (false or true)`), whereas most languages would give `yes`. Do not mix them in one condition; nest `if`s or use `assign`. The same applies to `when` expressions in the manifest.
- `{% comment %}` blocks are fine; wrap with `{%- comment -%}` and `{%- endcomment -%}` if you also want to trim surrounding whitespace.
- Missing variables are silently empty: `{{ missing }}` and `{{ missing.deeper }}` print nothing. Typos pass silently, so check output.
- The final newline is managed for you: trailing blank lines are trimmed and one final newline is added to nonempty content.
- Template errors report `SG3001` with the template name and position: `SG3001 badf/t:2:1 Template badf/t: undefined filter: bogus_filter, file:t.liquid, line:2, col:1`.

## Worked example: override the C# header

Goal: a C# file banner that lists the source schema. In a copy of the shop project, keep the `csharp` target (or select it with `-t csharp`) and eject only the header:

```
$ structogen templates eject csharp header
Written: C:\proj\templates\csharp\header.liquid
Ejected files in a project template directory override built-ins.
```

The ejected file is the built-in header:

```liquid
{%- if header != blank -%}
{{ header | comment: '// ' }}

{% endif -%}
```

Replace `templates/csharp/header.liquid` with:

```liquid
{%- if header != blank -%}
// <auto-generated>
{{ header | comment: '//   ' }}
//   Source: {{ type.source }}
// </auto-generated>

{% endif -%}
```

For this output, set `"header": "Generated by Structogen {{ structogen.version }}. Do not edit."` in `structogen.json` and keep the shop project’s C# `"options": { "namespace": "Shop.Models" }`:

```
$ structogen templates list
cpp  plugin
csharp  project, plugin
java  plugin
javascript  plugin
python  plugin
typescript  plugin
$ structogen templates show csharp | tail -8
class  plugin
enum  plugin
header  project
partials/default-value  plugin
partials/doc-comment  plugin
partials/property  plugin
partials/usings  plugin
partials/value-type  plugin
$ structogen generate -t csharp
SG1003 C:/proj/schemas/common.schema.json Root only holds definitions; no root type generated
csharp: 8 file(s) written
$ head -12 generated/csharp/Money.cs
// <auto-generated>
//   Generated by Structogen 0.1.0. Do not edit.
//   Source: schemas/common.schema.json
// </auto-generated>

#nullable enable

using System.Text.Json.Serialization;

namespace Shop.Models;

public class Money
```

Only the header changed; `class`, `enum` and the partials still come from the built-in set. The same file for all projects of one user: put it in `~/.structogen/templates/csharp/header.liquid`.

## Worked example: a new set (markdown-docs)

One Markdown page per type plus an index. Project layout (the shop schemas copied to `schemas/`):

```
md-example/
  structogen.json
  schemas/ (shop fixture)
  templates/markdown-docs/
    template-set.json
    type.liquid
    index.liquid
```

`structogen.json`:

```json
{
  "schemas": ["schemas/**/*.json"],
  "outputDir": "docs-out",
  "header": "Generated by Structogen {{ structogen.version }}. Do not edit.",
  "targets": {
    "markdown-docs": { "options": { "title": "Shop data model" } }
  }
}
```

`templates/markdown-docs/template-set.json`:

```json
{
  "name": "markdown-docs",
  "displayName": "Markdown reference",
  "fileExtension": ".md",
  "options": { "title": "Data model" },
  "naming": { "type": "pascal", "file": "kebab", "property": "preserve", "enumMember": "preserve" },
  "typeMap": {
    "string": "string",
    "integer": "integer",
    "number": "number",
    "boolean": "boolean",
    "any": "any",
    "string:date-time": "string (date-time)",
    "string:uuid": "string (uuid)"
  },
  "typeExpressions": {
    "array": "list of {{ items }}",
    "map": "map of string to {{ values }}",
    "nullable": "{{ type }} or null"
  },
  "outputs": [
    { "template": "type", "for": "type", "path": "{{ type.names.file }}{{ set.fileExtension }}" },
    { "template": "index", "for": "once", "path": "README.md" }
  ]
}
```

`templates/markdown-docs/type.liquid`:

```liquid
{% if header != blank -%}
<!-- {{ header }} -->

{% endif -%}
# {{ type.name }}

{% if type.description != blank -%}
{{ type.description }}

{% endif -%}
Defined in `{{ type.source }}`.

{% if type.kind == 'enum' -%}
| Value | Identifier |
| --- | --- |
{% for v in type.values -%}
| `{{ v.value }}` | `{{ v.identifier }}` |
{% endfor -%}
{% else -%}
| Property | Type | Required | Notes |
| --- | --- | --- | --- |
{% for p in type.properties -%}
| `{{ p.name }}` | {% if p.isNamed %}[{{ p.baseType }}]({{ p.typeRef.name | kebab_case }}.md){% else %}{{ p.type }}{% endif %} | {% if p.required %}yes{% else %}no{% endif %} | {{ p.description }}{% if p.deprecated %} (deprecated){% endif %} |
{% endfor -%}
{% endif -%}
```

`templates/markdown-docs/index.liquid`:

```liquid
{% if header != blank -%}
<!-- {{ header }} -->

{% endif -%}
# {{ options.title }}

{% for t in types -%}
- [{{ t.name }}]({{ t.names.file }}.md) ({{ t.kind }}){% if t.description != blank %} - {{ t.description }}{% endif %}
{% endfor -%}
```

Run:

```
$ structogen templates list
cpp  plugin
csharp  plugin
java  plugin
javascript  plugin
markdown-docs  project
python  plugin
typescript  plugin
$ structogen generate -v
SG1003 C:/proj/schemas/common.schema.json Root only holds definitions; no root type generated
markdown-docs: 9 file(s) written
  docs-out/markdown-docs/money.md
  docs-out/markdown-docs/tree-node.md
  docs-out/markdown-docs/customer.md
  docs-out/markdown-docs/customer-address.md
  docs-out/markdown-docs/customer-tier.md
  docs-out/markdown-docs/order.md
  docs-out/markdown-docs/order-lines-item.md
  docs-out/markdown-docs/order-status.md
  docs-out/markdown-docs/README.md
```

`docs-out/markdown-docs/README.md`:

```
<!-- Generated by Structogen 0.1.0. Do not edit. -->

# Shop data model

- [Money](money.md) (object)
- [TreeNode](tree-node.md) (object)
- [Customer](customer.md) (object)
- [CustomerAddress](customer-address.md) (object)
- [CustomerTier](customer-tier.md) (enum)
- [Order](order.md) (object) - A customer order.
- [OrderLinesItem](order-lines-item.md) (object)
- [OrderStatus](order-status.md) (enum) - Lifecycle of an order.
```

`docs-out/markdown-docs/order.md`:

```
<!-- Generated by Structogen 0.1.0. Do not edit. -->

# Order

A customer order.

Defined in `schemas/order.schema.json`.

| Property | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string (uuid) | yes | Order id. |
| `customer` | [Customer](customer.md) | yes |  |
| `status` | [OrderStatus](order-status.md) | yes |  |
| `lines` | list of OrderLinesItem | yes |  |
| `total` | [Money](money.md) | no |  |
| `createdAt` | string (date-time) | yes |  |
| `shippedAt` | string (date-time) or null | no |  |
| `notes` | string | no |  (deprecated) |
| `attributes` | map of string to string | no |  |
| `priority` | integer | no |  |
| `class` | string | no | Shipping class (a reserved word in most languages). |
| `tags` | list of string | no |  |
```

`docs-out/markdown-docs/order-status.md`:

```
<!-- Generated by Structogen 0.1.0. Do not edit. -->

# OrderStatus

Lifecycle of an order.

Defined in `schemas/order.schema.json`.

| Value | Identifier |
| --- | --- |
| `pending` | `pending` |
| `paid` | `paid` |
| `shipped` | `shipped` |
| `cancelled` | `cancelled` |
```

Notes on this example: `shippedAt` came out as `string (date-time) or null` because the property is nullable (`typeMap` `string:date-time`, then `typeExpressions.nullable`). Linking with `p.typeRef.name | kebab_case` mirrors `naming.file: kebab`; `type.references` gives the file names directly if you prefer. To ship the set to other projects, move the folder into a plugin ([plugins.md](plugins.md)) or into `~/.structogen/templates/`.

## Checklist for set authors

- Prefer `{% tag -%}` at line start; test empty output cases (a type without description, without properties).
- Test with the shop fixture (`test/fixtures/shop`): it has enums, maps, arrays, nullable and optional fields, a reserved word property (`class`), a self-referencing type (`TreeNode`) and a numeric enum.
- Use `!= blank` for optional text, never bare truthiness.
- Do not mix `and` and `or`.
- Keep paths in `outputs[].path` relative and unique across targets writing to the same folder.
- Run `structogen generate --check` in CI to detect drift between templates, schemas and committed output.
