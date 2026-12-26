# Build, test and packaging lessons

- **Scope:** Pitfalls met when building, testing, upgrading and packaging Structogen.
- **Keywords:** pitfalls, Electron Forge, Angular assets, pkg, Vitest, worktrees, CodeQL, regular expressions
- **Status:** lore
- **Updated:** 2026-12-26
- **Sources:** `packages/desktop/package.json`; `packages/cli/package.json`; `packages/frontend/angular.json`; `vitest.config.ts`; CI runs of 2026-12-11

## Packaging

- **Electron Forge 8** emits the main bundle as `.webpack/main/index.cjs`; `main` in
  `packages/desktop/package.json` must name that file, not the folder.
- Packaging needs the renderer and icons copied first (`pnpm copy:renderer`,
  `pnpm copy:icons`), or it fails with `ENOENT ... src/renderer`.
- If the Electron binary is missing after an install, its install script was not approved: run
  `pnpm approve-builds`, or `node install.js` inside the electron package.
- **`pkg`** downloads a Node base binary per target. When that Node line is no longer published
  it gets a 404 and falls back to compiling Node from source. Move the targets to a current line.

## Upgrades

- Angular rejects asset paths outside the workspace root. Keep icons in
  `packages/frontend/public/`.
- Packages that expose only ESM `exports` need `eslint-import-resolver-typescript`, or lint
  reports `import/no-unresolved`.

## Tests

- Vitest resolves workspace packages to their sources. Without those aliases, tests silently run
  against a stale `dist`.
- Run the frontend tests alone. Next to a heavy job they fail with "Timeout waiting for worker
  to respond", which is not a real failure.
- The Java and C++ compile checks skip where `javac` or `g++` is missing; CI runs them.

## Code scanning

- `/\/+$/` on input of any length backtracks polynomially (CodeQL `js/polynomial-redos`). Use
  `trimTrailingSlashes`.
- GitHub's default CodeQL setup picks C/C++ from the generated golden files and then fails,
  because there is nothing to build. Keep C/C++ out of its language list.
