import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderFixture, repoRoot } from "./golden.js";

describe("golden helper", () => {
  it("renders the shop fixture through an on-disk set mounted as a plugin", async () => {
    const result = await renderFixture({
      target: "mini",
      plugins: [{ name: "mini-plugin", templateSets: [{ name: "mini", dir: path.join(repoRoot, "test/fixtures/sets/mini") }] }],
    }).catch((e) => e);
    // The shop project has no `mini` target: the engine must say so instead of throwing.
    expect(result.success).toBe(false);
    expect(result.diagnostics.map((d: { code: string }) => d.code)).toContain("SG4004");
  });

  it("renders every type of the shop fixture with a set", async () => {
    const { StructogenEngine } = await import("@xpleria/structogen-core");
    const { memoryFsFrom } = await import("./golden.js");
    const engine = new StructogenEngine({
      fileSystem: memoryFsFrom({
        "/proj": path.join(repoRoot, "test/fixtures/shop"),
        "/sets/mini": path.join(repoRoot, "test/fixtures/sets/mini"),
      }),
      baseDir: "/proj",
      plugins: [{ name: "mini-plugin", templateSets: [{ name: "mini", dir: "/sets/mini" }] }],
      version: "0.0.0-test",
    });
    const result = await engine.preview({ schemas: ["schemas/*.json"], targets: ["mini"] });
    expect(result.errors).toEqual([]);
    const names = (result.files ?? []).map((f) => f.path).sort();
    expect(names).toEqual(
      [
        "customer.txt",
        "customer-address.txt",
        "customer-tier.txt",
        "money.txt",
        "order.txt",
        "order-lines-item.txt",
        "order-status.txt",
        "tree-node.txt",
      ]
        .map((n) => `generated/mini/${n}`)
        .sort(),
    );
    const order = result.files!.find((f) => f.path.endsWith("/order.txt"))!.content;
    expect(order).toContain("object Order");
    expect(order).toContain("- customer: Customer");
  });
});
