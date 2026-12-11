import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const pkg = (p: string) => fileURLToPath(new URL(`./packages/${p}`, import.meta.url));
const generators = ["csharp", "typescript", "javascript", "python", "java", "cpp"];

/**
 * Tests for the Node packages. Workspace packages resolve to their sources, so
 * `pnpm test` needs no prior build. The Angular frontend keeps its own runner (`ng test`).
 */
export default defineConfig({
  resolve: {
    alias: {
      "@xpleria/structogen-common": pkg("common/src/index.ts"),
      "@xpleria/structogen-utils": pkg("utils/src/index.ts"),
      "@xpleria/structogen-core": pkg("core/src/index.ts"),
      ...Object.fromEntries(
        generators.map((g) => [
          `@xpleria/structogen-generator-${g}`,
          pkg(`generators/structogen-generator-${g}/src/index.ts`),
        ]),
      ),
    },
  },
  test: {
    include: [
      "packages/{common,utils,core,cli}/src/**/*.test.ts",
      "packages/desktop/electron/**/*.test.ts",
      "packages/generators/*/src/**/*.test.ts",
      "test/**/*.test.ts",
    ],
    environment: "node",
    // CLI integration tests spawn real file IO and run alongside compile checks; 5 s is too tight under load.
    testTimeout: 30_000,
  },
});
