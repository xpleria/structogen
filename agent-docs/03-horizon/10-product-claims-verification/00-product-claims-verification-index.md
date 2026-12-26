# Product claims verification index

- **Scope:** Decide what to do with `README.json`, whose product claims no longer match Structogen.
- **Keywords:** README.json, capability claims, product description
- **Status:** horizon: idea
- **Updated:** 2026-12-26
- **Sources:** `../../../README.json`; `../../../README.md`; `../../../docs/`

## What and why

This topic was opened on 2026-10-29 because `README.md` and `README.json` described features
that did not exist. Those features have since been built and `README.md` was rewritten to match.
`README.json` was not touched and is now wrong in other ways:

- It leaves Java out of the built-in languages and uses it as an example of an external plugin.
- It says the desktop app imports and edits schemas; they are read-only there.
- It doesn't mention template sets, the main way to customize output.

No code in the repo reads the file.

## Origin and start conditions

- **Origin:** Found in the documentation inventory on 2026-10-29. The owner approved adding the
  topic that day ("Include the horizon topic").
- **Needed to start:** The owner decides whether to delete `README.json`, correct it, or leave it.
