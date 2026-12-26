# Dependency overrides and patches

- **Scope:** Why some transitive packages are forced to newer versions or patched, and when to remove each entry.
- **Keywords:** dependencies, security, overrides, patches, pnpm, Dependabot, Electron Forge
- **Status:** docs: current
- **Updated:** 2026-12-26
- **Sources:** `pnpm-workspace.yaml`; `patches/`

`pnpm-workspace.yaml` forces fixed versions of transitive packages whose parents still pin
vulnerable ones: `css-what`, `glob`, `minimatch`, `tar`, `uuid` and `websocket-driver`.
Dependabot cannot update these itself. Remove an entry once its parent ships a fixed range.

`patches/electron-installer-common@0.10.4.patch` adapts that package to the promise API of
`glob` 9 and later, which the `glob` override brings in. Only the Linux deb and rpm makers use
it. Remove it when the package supports the newer `glob` itself.

After changing either, run `pnpm install`, `pnpm audit` and the desktop packaging.
