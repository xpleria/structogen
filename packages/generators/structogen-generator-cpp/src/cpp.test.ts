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
const setDir = path.join(here, "..", "templates", "cpp");

function readTree(dir: string, prefix: string, into: Record<string, string>): void {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) readTree(path.join(dir, e.name), `${prefix}/${e.name}`, into);
    else into[`${prefix}/${e.name}`] = fs.readFileSync(path.join(dir, e.name), "utf8").replace(/\r\n/g, "\n");
  }
}

/** Renders the shop fixture with extra project files layered over the built-in set. */
async function render(extra: Record<string, string> = {}, targetOptions?: Record<string, unknown>) {
  const files: Record<string, string> = {};
  readTree(fixtureDir, "/proj", files);
  readTree(setDir, "/plugins/0/cpp", files);
  if (targetOptions) {
    const project = JSON.parse(files["/proj/structogen.json"]!);
    project.targets.cpp.options = targetOptions;
    files["/proj/structogen.json"] = JSON.stringify(project);
  }
  Object.assign(files, extra);
  const engine = new StructogenEngine({
    fileSystem: new MemoryFileSystem(files),
    baseDir: "/proj",
    plugins: [{ ...plugin, templateSets: [{ name: "cpp", dir: "/plugins/0/cpp" }] }],
    version: "0.0.0-test",
  });
  return engine.preview({ projectFile: "/proj/structogen.json", targets: ["cpp"] });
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

interface Compiler {
  command: string;
  args: (source: string, includeDir: string) => string[];
}
function findCompiler(): Compiler | undefined {
  const gnu = (command: string): Compiler => ({
    command,
    args: (source, includeDir) => ["-std=c++17", "-fsyntax-only", "-Wall", "-Wextra", "-I", includeDir, source],
  });
  for (const command of ["g++", "clang++"]) {
    if (spawnSync(command, ["--version"], { encoding: "utf8" }).status === 0) return gnu(command);
  }
  // MSVC `cl` prints its banner on stderr and exits non-zero without input; just check it starts.
  const cl = spawnSync("cl", ["/?"], { encoding: "utf8" });
  if (!cl.error) {
    return {
      command: "cl",
      args: (source, includeDir) => ["/nologo", "/std:c++17", "/EHsc", "/Zs", `/I${includeDir}`, source],
    };
  }
  return undefined;
}
const compiler = findCompiler();

const MAIN = `#include <string>
#include "customer.hpp"
#include "customer_address.hpp"
#include "customer_tier.hpp"
#include "money.hpp"
#include "order.hpp"
#include "order_lines_item.hpp"
#include "order_status.hpp"
#include "tree_node.hpp"

int main() {
    shop::TreeNode root;
    root.label = "root";
    root.children = std::vector<shop::TreeNode>{shop::TreeNode{}};
    shop::Customer customer;
    customer.manager = std::make_shared<shop::Customer>();
    shop::Order order;
    order.status = shop::OrderStatus::Paid;
    order.priority = 1;
    order.notes = "legacy";
    std::string text = shop::to_string(order.status);
    shop::OrderStatus parsed = shop::order_status_from_string(text);
    shop::CustomerTier tier = shop::CustomerTier::Value2;
    return (parsed == order.status && static_cast<int>(tier) == 2) ? 0 : 1;
}
`;

describe("cpp template set", () => {
  it("includes overridden filenames for referenced types", async () => {
    const r = await render({ "/proj/templates/cpp/template-set.json": JSON.stringify({ naming: { file: "pascal" } }) });
    expect(r.errors).toEqual([]);
    expect(r.files?.find(f => f.path.endsWith("/Order.hpp"))?.content).toContain('#include "OrderStatus.hpp"');
  });
  it("initializes enum defaults", async () => {
    const schema = JSON.stringify({ title: "Ticket", type: "object", properties: { status: { type: "string", enum: ["pending", "done"], default: "pending" } } });
    const r = await render({ "/proj/schemas/ticket.json": schema });
    expect(r.files?.find(f => f.path.endsWith("/ticket.hpp"))?.content).toContain("TicketStatus::Pending");
  });
  it("matches the golden files for the shop fixture", async () => {
    const result = await renderFixture({ target: "cpp", plugins: [plugin] });
    expectGolden(result, goldenDir, "generated/cpp");
  });

  it("omits the namespace when the option is empty", async () => {
    const result = await render({}, { namespace: "" });
    expect(result.errors).toEqual([]);
    const order = result.files?.find((f) => f.path.endsWith("/order.hpp"))?.content ?? "";
    expect(order).not.toContain("namespace");
    expect(order).toContain("struct Order {");
  });

  it("renders corner cases without template errors", async () => {
    const result = await render({ "/proj/schemas/edge.schema.json": EDGE_SCHEMA });
    expect(result.errors).toEqual([]);
    expect(result.files?.length).toBeGreaterThan(8);
  });

  it("overriding only header.liquid changes only the header lines", async () => {
    const baseline = await render();
    const custom = await render({ "/proj/templates/cpp/header.liquid": "/* CUSTOM {{ header }} */\n\n" });
    expect(custom.errors).toEqual([]);
    expect(custom.files?.length).toBe(baseline.files?.length);
    for (const file of custom.files ?? []) {
      const base = baseline.files?.find((f) => f.path === file.path)?.content ?? "";
      expect(file.content.startsWith("/* CUSTOM Generated by Structogen. Do not edit. */\n\n")).toBe(true);
      expect(file.content.split("\n").slice(2)).toEqual(base.split("\n").slice(2));
    }
  });

  describe.skipIf(!compiler)("compile check", () => {
    it(
      "compiles the golden headers as C++17",
      () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sg-cpp-"));
        try {
          for (const name of fs.readdirSync(goldenDir)) fs.copyFileSync(path.join(goldenDir, name), path.join(tmp, name));
          const source = path.join(tmp, "main.cpp");
          fs.writeFileSync(source, MAIN);
          const r = spawnSync(compiler!.command, compiler!.args(source, tmp), { encoding: "utf8", cwd: tmp });
          expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
        } finally {
          fs.rmSync(tmp, { recursive: true, force: true });
        }
      },
      120_000,
    );
  });
});
