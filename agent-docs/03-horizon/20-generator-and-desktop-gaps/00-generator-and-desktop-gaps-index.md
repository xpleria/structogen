# Generator and desktop gaps

- **Scope:** Known gaps left when template-driven generation was accepted. None is authorized for implementation.
- **Keywords:** gaps, desktop UI, installers, plugins, unions, generated code, limitations
- **Status:** horizon: deferred
- **Updated:** 2026-12-26
- **Sources:** deferred from the forge topic "Template-driven generation"
- **Sign-off:** owner acceptance 2026-12-26, Discord message 1586392659923304460 ("It's accepted"), given on the summary that listed these gaps as future work.

## Desktop app

| ID | Gap |
| --- | --- |
| G-01 | Target languages can't be added or removed in the UI; edit `structogen.json` instead. |
| G-02 | Schemas are read-only. |
| G-03 | The template editor is a plain text area without highlighting. |
| G-04 | Reverting or ejecting a template asks for no confirmation. |
| G-05 | The browser mock bridge is bundled into the production renderer. |

## Not tested

| ID | Gap |
| --- | --- |
| G-06 | The desktop installers (`make`) have never been built, including the Linux makers that use the patched `electron-installer-common`. |
| G-07 | Loading user or project plugins in the packaged desktop app is wired but untested. |

## Generation

| ID | Gap |
| --- | --- |
| G-08 | Unions and discriminators other than "X or null" become `any`. |
| G-09 | Python classes have no `to_dict`/`from_dict`. |
| G-10 | Java classes have no `equals`, `hashCode` or `toString`. |
| G-11 | C++ can't express two types that contain each other by value. |
| G-12 | JavaScript copies nested arrays of objects (`T[][]`) instead of converting them to class instances. |
| G-13 | A plugin's set can't `extends` a set of the same name from a lower-priority plugin. |

## Needed to start

The owner picks the gaps to work on. Each picked group becomes its own forge topic.
