import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryFileSystem } from "@xpleria/structogen-utils";
import {
  discoverPlugins,
  isStructogenPlugin,
  loadPluginModule,
  loadProjectPlugins,
} from "../index.js";
import { trimTrailingSlashes } from "./node-loader.js";

let dir: string;
const write = (rel: string, content: string) => {
  const full = path.join(dir, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
};
const pkg = (name: string, main = "index.js") => JSON.stringify({ name, version: "1.0.0", type: "module", main });
const good = (name: string) => `export default { name: ${JSON.stringify(name)}, templateSets: [{ name: "x", dir: "/x" }], filters: { up: (s) => String(s).toUpperCase() } };\n`;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "sg-plugin-"));
  write("project/node_modules/structogen-generator-fix/package.json", pkg("structogen-generator-fix"));
  write("project/node_modules/structogen-generator-fix/index.js", good("structogen-generator-fix"));
  write("project/node_modules/@acme/structogen-generator-scoped/package.json", pkg("@acme/structogen-generator-scoped"));
  write("project/node_modules/@acme/structogen-generator-scoped/index.js", `export const plugin = { name: "scoped" };\n`);
  write("project/node_modules/structogen-generator-bad/package.json", pkg("structogen-generator-bad"));
  write("project/node_modules/structogen-generator-bad/index.js", `export default { nope: true };\n`);
  write("project/node_modules/structogen-generator-broken/package.json", pkg("structogen-generator-broken"));
  write("project/node_modules/structogen-generator-broken/index.js", `throw new Error("kaboom");\n`);
  write("project/node_modules/unrelated/package.json", pkg("unrelated"));
  write("project/node_modules/unrelated/index.js", good("unrelated"));
  write("user-plugins/mine/package.json", pkg("mine"));
  write("user-plugins/mine/index.js", good("mine"));
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const real = {
  isDirectory: async (p: string) => (await import("node:fs")).statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false,
  readDir: async (p: string) => (await import("node:fs")).readdirSync(p),
  pathExists: async (p: string) => (await import("node:fs")).existsSync(p),
  readFile: async (p: string) => (await import("node:fs")).readFileSync(p, "utf8"),
  writeFile: async () => undefined,
};

describe("loadPluginModule", () => {
  it("loads a default-export plugin resolved from a project dir", async () => {
    const r = await loadPluginModule("structogen-generator-fix", path.join(dir, "project"));
    expect(r.diagnostics).toEqual([]);
    expect(r.plugin?.name).toBe("structogen-generator-fix");
    expect((r.plugin!.filters!.up as (s: string) => string)("a")).toBe("A");
  });

  it("accepts a named `plugin` export and scoped packages", async () => {
    const r = await loadPluginModule("@acme/structogen-generator-scoped", path.join(dir, "project"));
    expect(r.plugin?.name).toBe("scoped");
  });

  it("SG5001 for an invalid shape, SG5002 for unresolvable or throwing modules; never throws", async () => {
    const from = path.join(dir, "project");
    const bad = await loadPluginModule("structogen-generator-bad", from);
    expect(bad.plugin).toBeUndefined();
    expect(bad.diagnostics[0]).toMatchObject({ code: "SG5001", severity: "error" });
    expect((await loadPluginModule("does-not-exist", from)).diagnostics[0].code).toBe("SG5002");
    const broken = await loadPluginModule("structogen-generator-broken", from);
    expect(broken.diagnostics[0]).toMatchObject({ code: "SG5002" });
    expect(broken.diagnostics[0].message).toContain("kaboom");
  });

  it("isStructogenPlugin validates the shape", () => {
    expect(isStructogenPlugin({ name: "a" })).toBe(true);
    expect(isStructogenPlugin({ name: "a", templateSets: [{ name: "x" }] })).toBe(false);
    expect(isStructogenPlugin({ name: "a", filters: { f: 1 } })).toBe(false);
    expect(isStructogenPlugin(null)).toBe(false);
  });
});

describe("discoverPlugins / loadProjectPlugins", () => {
  it("scans node_modules (plain + scoped) and the user dir via the FileSystem (MemoryFileSystem)", async () => {
    const fs = new MemoryFileSystem({
      "/p/node_modules/structogen-generator-a/package.json": "{}",
      "/p/node_modules/@s/structogen-generator-b/package.json": "{}",
      "/p/node_modules/@s/other/package.json": "{}",
      "/p/node_modules/lodash/package.json": "{}",
      "/u/plugins/mine/package.json": "{}",
    });
    const found = await discoverPlugins(fs, "/p", "/u/plugins");
    expect(found.map((d) => [d.specifier, d.origin])).toEqual([
      ["@s/structogen-generator-b", "project"],
      ["structogen-generator-a", "project"],
      ["/u/plugins/mine", "user"],
    ]);
    expect(await discoverPlugins(new MemoryFileSystem(), "/none")).toEqual([]);
  });

  it("loads discovered plugins; failures are SG5002 warnings", async () => {
    const r = await loadProjectPlugins({
      fileSystem: real,
      projectDir: path.join(dir, "project").replace(/\\/g, "/"),
      userPluginDir: path.join(dir, "user-plugins").replace(/\\/g, "/"),
    });
    expect(r.plugins.map((p) => [p.plugin.name, p.origin])).toEqual([
      ["scoped", "project"],
      ["structogen-generator-fix", "project"],
      ["mine", "user"],
    ]);
    expect(r.diagnostics.map((d) => [d.code, d.severity]).sort()).toEqual([
      ["SG5002", "warning"],
      ["SG5002", "warning"],
    ]);
  });

  it("an explicit empty plugin list disables project and user discovery", async () => {
    const r = await loadProjectPlugins({
      fileSystem: real,
      projectDir: path.join(dir, "project").replace(/\\/g, "/"),
      userPluginDir: path.join(dir, "user-plugins").replace(/\\/g, "/"),
      explicit: [],
    });
    expect(r).toEqual({ plugins: [], diagnostics: [] });
  });

  it("explicit plugins disable discovery; failures stay errors", async () => {
    const r = await loadProjectPlugins({
      fileSystem: real,
      projectDir: path.join(dir, "project").replace(/\\/g, "/"),
      explicit: ["structogen-generator-fix", "missing-plugin"],
    });
    expect(r.plugins.map((p) => [p.plugin.name, p.origin])).toEqual([["structogen-generator-fix", "project"]]);
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0]).toMatchObject({ code: "SG5002", severity: "error" });
  });
});

describe("trimTrailingSlashes", () => {
  it("strips only trailing slashes, in linear time", () => {
    expect(trimTrailingSlashes("C:/proj///")).toBe("C:/proj");
    expect(trimTrailingSlashes("/a/b")).toBe("/a/b");
    expect(trimTrailingSlashes("///")).toBe("");
    const hostile = "/".repeat(200_000) + "x";
    const t0 = Date.now();
    expect(trimTrailingSlashes(hostile)).toBe(hostile);
    expect(Date.now() - t0).toBeLessThan(200);
  });
});
