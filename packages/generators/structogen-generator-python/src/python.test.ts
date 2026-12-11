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

/** First working Python launcher: `py` (Windows), `python3`, `python`. */
function findPython(): string | undefined {
  for (const cmd of ["py", "python3", "python"]) {
    const r = spawnSync(cmd, ["--version"], { encoding: "utf8" });
    if (r.status === 0 && /Python 3/.test(`${r.stdout}${r.stderr}`)) return cmd;
  }
  return undefined;
}
const python = findPython();

const fixtureDir = path.join(here, "../../../../test/fixtures/shop");
const setDir = path.join(here, "..", "templates", "python");

function readTree(dir: string, prefix: string, into: Record<string, string>): void {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) readTree(path.join(dir, e.name), `${prefix}/${e.name}`, into);
    else into[`${prefix}/${e.name}`] = fs.readFileSync(path.join(dir, e.name), "utf8").replace(/\r\n/g, "\n");
  }
}

/** Renders the shop fixture with extra project files layered over the built-in set. */
async function render(extra: Record<string, string> = {}) {
  const files: Record<string, string> = {};
  readTree(fixtureDir, "/proj", files);
  readTree(setDir, "/plugins/0/python", files);
  Object.assign(files, extra);
  const engine = new StructogenEngine({
    fileSystem: new MemoryFileSystem(files),
    baseDir: "/proj",
    plugins: [{ ...plugin, templateSets: [{ name: "python", dir: "/plugins/0/python" }] }],
    version: "0.0.0-test",
  });
  return engine.preview({ projectFile: "/proj/structogen.json", targets: ["python"] });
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

/** Copies rendered files into <tmp>/<pkg>/ and runs `body(python, tmp)`. */
function withPackage(files: Array<{ name: string; content: string }>, body: (tmp: string) => void): void {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sg-python-"));
  try {
    fs.mkdirSync(path.join(tmp, "shop"));
    for (const f of files) fs.writeFileSync(path.join(tmp, "shop", f.name), f.content);
    body(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

describe("python template set", () => {
  it("initializes enum defaults", async () => {
    const schema = JSON.stringify({ title: "Ticket", type: "object", properties: { status: { type: "string", enum: ["pending", "done"], default: "pending" } } });
    const r = await render({ "/proj/schemas/ticket.json": schema });
    expect(r.files?.find(f => f.path.endsWith("/ticket.py"))?.content).toContain("TicketStatus.PENDING");
    if (python) withPackage((r.files ?? []).map(f => ({ name: path.basename(f.path), content: f.content })), tmp => {
      const run = spawnSync(python, ["-c", "from shop.ticket import Ticket; assert Ticket().status.value == 'pending'"], { cwd: tmp, encoding: "utf8" });
      expect(run.stderr).toBe("");
      expect(run.status).toBe(0);
    });
  });
  it("matches the golden files for the shop fixture", async () => {
    const result = await renderFixture({ target: "python", plugins: [plugin] });
    expectGolden(result, goldenDir, "generated/python");
  });

  it("escapes reserved words and keeps the JSON name", async () => {
    const result = await renderFixture({ target: "python", plugins: [plugin] });
    const order = result.files?.find((f) => f.path.endsWith("/order.py"))?.content ?? "";
    expect(order).toContain('class_: Optional[str] = field(default=None, metadata={"json": "class"})');
  });

  it("overriding only header.liquid changes only the header lines", async () => {
    const baseline = await render();
    const custom = await render({ "/proj/templates/python/header.liquid": "# CUSTOM {{ header }}\n\n" });
    expect(custom.errors).toEqual([]);
    expect(custom.files?.length).toBe(baseline.files?.length);
    for (const file of custom.files ?? []) {
      const base = baseline.files?.find((f) => f.path === file.path)?.content ?? "";
      expect(file.content.startsWith("# CUSTOM Generated by Structogen. Do not edit.\n\n")).toBe(true);
      expect(file.content.split("\n").slice(2)).toEqual(base.split("\n").slice(2));
    }
  });

  describe.skipIf(!python)("compile check", () => {
    it(
      "compiles and imports the golden output",
      () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sg-python-"));
        try {
          const pkg = path.join(tmp, "shop");
          fs.mkdirSync(pkg);
          const names = fs.readdirSync(path.join(goldenDir)).filter((n) => n.endsWith(".py"));
          for (const n of names) fs.copyFileSync(path.join(goldenDir, n), path.join(pkg, n));
          for (const n of names) {
            const r = spawnSync(python!, ["-m", "py_compile", path.join(pkg, n)], { encoding: "utf8" });
            expect(r.status, `${n}: ${r.stderr}`).toBe(0);
          }
          const modules = names.map((n) => n.replace(/\.py$/, "")).filter((n) => n !== "__init__");
          const script = [
            "import importlib, datetime, uuid",
            ...modules.map((m) => `importlib.import_module("shop.${m}")`),
            "from shop import Money, TreeNode, Customer, CustomerTier, Order, OrderStatus",
            "from dataclasses import fields",
            "node = TreeNode(label='root', children=[TreeNode(label='leaf')])",
            "assert node.children[0].label == 'leaf'",
            "assert Money(amount=1.5, currency='EUR').currency == 'EUR'",
            "customer = Customer(id=1, name='Ada')",
            "assert customer.active is True and customer.manager is None",
            "assert CustomerTier(2) == 2 and OrderStatus('paid') is OrderStatus.PAID",
            "order = Order(id=uuid.uuid4(), customer=customer, status=OrderStatus.PENDING, lines=[], created_at=datetime.datetime.now())",
            "assert order.priority == 0 and order.class_ is None",
            "assert [f.metadata['json'] for f in fields(Order) if f.name == 'created_at'] == ['createdAt']",
            "",
          ].join("\n");
          fs.writeFileSync(path.join(tmp, "check.py"), script);
          const r = spawnSync(python!, ["check.py"], { cwd: tmp, encoding: "utf8" });
          expect(r.status, r.stderr).toBe(0);
        } finally {
          fs.rmSync(tmp, { recursive: true, force: true });
        }
      },
      60_000,
    );

    it(
      "compiles and imports corner cases",
      async () => {
        const result = await render({ "/proj/schemas/edge.schema.json": EDGE_SCHEMA });
        expect(result.errors).toEqual([]);
        const files = (result.files ?? []).map((f) => ({ name: path.basename(f.path), content: f.content }));
        withPackage(files, (tmp) => {
          const script = [
            "from shop import Edge, EdgeMode, EdgeRatio, Empty",
            "edge = Edge(nick=None, mode=EdgeMode.IN_PROGRESS)",
            "assert edge.tags == ['a', 'b'] and edge.meta == {} and edge.score == 2 and edge.big == 5",
            "assert edge.label == 'say \"hi\"' and edge.self is None and Empty() == Empty()",
            "assert EdgeMode('2fast') is EdgeMode.VALUE_2_FAST and EdgeRatio(1.5).value == 1.5",
            "assert Edge(nick='x', mode=EdgeMode.CLASS).tags is not edge.tags",
            "",
          ].join("\n");
          fs.writeFileSync(path.join(tmp, "check.py"), script);
          const r = spawnSync(python!, ["check.py"], { cwd: tmp, encoding: "utf8" });
          expect(r.status, r.stderr).toBe(0);
        });
      },
      60_000,
    );
  });
});
