import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MemoryFileSystem } from "@xpleria/structogen-utils";
import { StructogenEngine } from "@xpleria/structogen-core";
import { expectGolden, renderFixture } from "../../../../test/support/golden.js";
import { plugin } from "./index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const goldenDir = path.join(here, "__golden__", "shop");
const fixtureDir = path.join(here, "../../../../test/fixtures/shop");
const setDir = path.join(here, "..", "templates", "java");

function readTree(dir: string, prefix: string, into: Record<string, string>): void {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) readTree(path.join(dir, e.name), `${prefix}/${e.name}`, into);
    else into[`${prefix}/${e.name}`] = fs.readFileSync(path.join(dir, e.name), "utf8").replace(/\r\n/g, "\n");
  }
}

/** Renders the shop fixture with extra project files / a replaced structogen.json. */
async function render(extra: Record<string, string> = {}, targetOptions?: Record<string, unknown>) {
  const files: Record<string, string> = {};
  readTree(fixtureDir, "/proj", files);
  readTree(setDir, "/plugins/0/java", files);
  if (targetOptions) {
    const project = JSON.parse(files["/proj/structogen.json"]!);
    project.targets.java.options = targetOptions;
    files["/proj/structogen.json"] = JSON.stringify(project);
  }
  Object.assign(files, extra);
  const engine = new StructogenEngine({
    fileSystem: new MemoryFileSystem(files),
    baseDir: "/proj",
    plugins: [{ ...plugin, templateSets: [{ name: "java", dir: "/plugins/0/java" }] }],
    version: "0.0.0-test",
  });
  return engine.preview({ projectFile: "/proj/structogen.json", targets: ["java"] });
}

/** A schema that exercises corner cases: no properties, float enum, defaults, keywords, formats. */
const EDGE_SCHEMA = JSON.stringify({
  title: "Edge",
  type: "object",
  required: ["nick", "mode"],
  properties: {
    nick: { type: ["string", "null"], description: "Line one.\nLine two." },
    mode: { type: "string", enum: ["in-progress", "2fast", "class", ""] },
    ratio: { type: "number", enum: [0.5, 1.5] },
    tags: { type: "array", items: { type: "string" }, default: ["a", "b"] },
    meta: { type: "object", additionalProperties: { type: "integer" }, default: {} },
    score: { type: "number", default: 2 },
    big: { type: "integer", format: "int64", default: 5 },
    label: { type: "string", default: 'say "hi"' },
    when: { type: "string", format: "date" },
    any: {},
    self: { $ref: "#" },
    empty: { $ref: "#/$defs/Empty" },
  },
  $defs: { Empty: { type: "object" } },
});

const has = (cmd: string): boolean => spawnSync(cmd, ["-version"], { encoding: "utf8" }).status === 0;
const javacAvailable = has("javac");

describe("java template set", () => {
  it("initializes enum defaults", async () => {
    const schema = JSON.stringify({ title: "Ticket", type: "object", properties: { status: { type: "string", enum: ["pending", "done"], default: "pending" } } });
    const r = await render({ "/proj/schemas/ticket.json": schema });
    expect(r.files?.find(f => f.path.endsWith("/Ticket.java"))?.content).toContain("TicketStatus.PENDING");
  });
  it("matches the golden files for the shop fixture", async () => {
    const result = await renderFixture({ target: "java", plugins: [plugin] });
    expectGolden(result, goldenDir, "generated/java");
  });

  it("follows the package option for folders and the package statement", async () => {
    const result = await render({}, { package: "org.acme" });
    expect(result.errors).toEqual([]);
    const order = result.files?.find((f) => f.path.endsWith("/org/acme/Order.java"));
    expect(order?.content).toContain("package org.acme;");
  });

  it("adds Jackson annotations when the jackson option is on", async () => {
    const result = await render({}, { package: "com.example.shop", jackson: true });
    expect(result.errors).toEqual([]);
    const order = result.files?.find((f) => f.path.endsWith("/Order.java"))?.content ?? "";
    expect(order).toContain("import com.fasterxml.jackson.annotation.JsonProperty;");
    expect(order).toContain('@JsonProperty("createdAt")');
    const status = result.files?.find((f) => f.path.endsWith("/OrderStatus.java"))?.content ?? "";
    expect(status).toContain("@JsonCreator");
    expect(status).toContain("@JsonValue");
  });

  it("renders corner cases without template errors", async () => {
    const result = await render({ "/proj/schemas/edge.schema.json": EDGE_SCHEMA });
    expect(result.errors).toEqual([]);
    expect(result.files?.length).toBeGreaterThan(8);
  });

  it("overriding only header.liquid changes only the header lines", async () => {
    const baseline = await render();
    const custom = await render({ "/proj/templates/java/header.liquid": "// CUSTOM {{ header }}\n\n" });
    expect(custom.errors).toEqual([]);
    expect(custom.files?.length).toBe(baseline.files?.length);
    for (const file of custom.files ?? []) {
      const base = baseline.files?.find((f) => f.path === file.path)?.content ?? "";
      expect(file.content.startsWith("// CUSTOM Generated by Structogen. Do not edit.\n\n")).toBe(true);
      expect(file.content.split("\n").slice(2)).toEqual(base.split("\n").slice(2));
    }
  });

  describe.skipIf(!javacAvailable)("compile check", () => {
    it(
      "compiles the golden output with javac",
      () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sg-java-"));
        try {
          const sources: string[] = [];
          const copy = (from: string, to: string): void => {
            fs.mkdirSync(to, { recursive: true });
            for (const e of fs.readdirSync(from, { withFileTypes: true })) {
              if (e.isDirectory()) copy(path.join(from, e.name), path.join(to, e.name));
              else {
                fs.copyFileSync(path.join(from, e.name), path.join(to, e.name));
                if (e.name.endsWith(".java")) sources.push(path.join(to, e.name));
              }
            }
          };
          copy(goldenDir, path.join(tmp, "src"));
          const r = spawnSync("javac", ["-Xlint:all", "-d", path.join(tmp, "out"), ...sources], { encoding: "utf8" });
          expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
        } finally {
          fs.rmSync(tmp, { recursive: true, force: true });
        }
      },
      120_000,
    );
  });
});
