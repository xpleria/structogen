/**
 * Golden-file helper shared by the built-in template-set tests.
 *
 * renderFixture() runs the real engine on test/fixtures/<fixture> (read from disk into a
 * MemoryFileSystem, so nothing is written) for one target, with the given plugins.
 * expectGolden() compares the rendered files with <goldenDir>/**; set UPDATE_GOLDEN=1 to
 * (re)write the golden files instead.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";
import { MemoryFileSystem } from "@xpleria/structogen-utils";
import { StructogenEngine, type StructogenPlugin } from "@xpleria/structogen-core";
import type { GenerateResult } from "@xpleria/structogen-common";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function readTree(dir: string, prefix: string, into: Record<string, string>): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const key = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) readTree(full, key, into);
    else into[key] = fs.readFileSync(full, "utf8").replace(/\r\n/g, "\n");
  }
}

/** Loads a directory from disk into a MemoryFileSystem rooted at `mountAt`. */
export function memoryFsFrom(dirs: Record<string, string>): MemoryFileSystem {
  const files: Record<string, string> = {};
  for (const [mountAt, dir] of Object.entries(dirs)) readTree(dir, mountAt, files);
  return new MemoryFileSystem(files);
}

export interface RenderFixtureOptions {
  fixture?: string; // default "shop"
  target: string;
  plugins: StructogenPlugin[];
}

/**
 * Renders a fixture project for one target. Plugin template-set dirs are mounted into the
 * memory FS under /plugins/<i>/<set>, so the plugin objects are rewritten accordingly.
 */
export async function renderFixture(opts: RenderFixtureOptions): Promise<GenerateResult> {
  const fixtureDir = path.join(repoRoot, "test", "fixtures", opts.fixture ?? "shop");
  const mounts: Record<string, string> = { "/proj": fixtureDir };
  const plugins = opts.plugins.map((p, i) => ({
    ...p,
    templateSets: (p.templateSets ?? []).map((s) => {
      const at = `/plugins/${i}/${s.name}`;
      mounts[at] = s.dir;
      return { name: s.name, dir: at };
    }),
  }));
  const engine = new StructogenEngine({
    fileSystem: memoryFsFrom(mounts),
    baseDir: "/proj",
    plugins,
    version: "0.0.0-test",
  });
  return engine.preview({ projectFile: "/proj/structogen.json", targets: [opts.target] });
}

/** Asserts rendered files equal the golden directory (or rewrites it with UPDATE_GOLDEN=1). */
export function expectGolden(result: GenerateResult, goldenDir: string, stripPrefix: string): void {
  expect(result.errors).toEqual([]);
  const actual: Record<string, string> = {};
  for (const f of result.files ?? []) {
    const rel = f.path.startsWith(stripPrefix) ? f.path.slice(stripPrefix.length).replace(/^\//, "") : f.path;
    actual[rel] = f.content;
  }
  if (process.env["UPDATE_GOLDEN"] === "1") {
    fs.rmSync(goldenDir, { recursive: true, force: true });
    for (const [rel, content] of Object.entries(actual)) {
      const p = path.join(goldenDir, rel);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, content);
    }
    return;
  }
  const expected: Record<string, string> = {};
  if (fs.existsSync(goldenDir)) readTree(goldenDir, "", expected);
  const norm = Object.fromEntries(Object.entries(expected).map(([k, v]) => [k.replace(/^\//, ""), v]));
  expect(Object.keys(actual).sort()).toEqual(Object.keys(norm).sort());
  for (const [rel, content] of Object.entries(actual)) expect(content, rel).toBe(norm[rel]);
}

export { repoRoot };
