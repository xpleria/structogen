# Dependency overrides and patches

- **Scope:** Why some transitive packages are forced to newer versions or patched, and when to remove each entry.
- **Keywords:** dependencies, security, overrides, patches, pnpm, Dependabot, Electron Forge
- **Status:** docs: current
- **Updated:** 2026-12-26
- **Sources:** `pnpm-workspace.yaml`; `patches/`

`pnpm-workspace.yaml` forces fixed versions of transitive packages whose parents still pin
vulnerable ones: `css-what`, `glob`, `minimatch`, `semver`, `tar`, `uuid` and
`websocket-driver`. Dependabot cannot update these itself. Remove an entry once its parent
ships a fixed range.

`beasties`, `css-select` and `htmlparser2` are overridden for a different reason: their older
versions use a vulnerable `domutils`. Forcing `domutils` alone installs cleanly but fails when
called (`adapter.isTag is not a function`), so its consumers move to versions built for
`domutils` 4. Remove these three once `@angular/build` uses `beasties` 0.5.7 or later and
`html-webpack-plugin` no longer brings in `renderkid` with the old versions.

`patches/electron-installer-common@0.10.4.patch` adapts that package to the promise API of
`glob` 9 and later, which the `glob` override brings in. Only the Linux deb and rpm makers use
it. Remove it when the package supports the newer `glob` itself.

After changing either, run `pnpm install`, `pnpm audit` and the desktop packaging.
