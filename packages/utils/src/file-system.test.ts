import { describe, expect, it } from "vitest";
import { MemoryFileSystem } from "./file-system.js";

describe("MemoryFileSystem", () => {
  it("reads, writes, lists and treats backslashes as slashes", async () => {
    const fs = new MemoryFileSystem({ "/p/a.txt": "A", "/p/sub/b.txt": "B" });
    expect(await fs.readFile("\\p\\a.txt")).toBe("A");
    expect(await fs.readDir("/p")).toEqual(["a.txt", "sub"]);
    expect(await fs.isDirectory("/p/sub")).toBe(true);
    expect(await fs.isDirectory("/p/a.txt")).toBe(false);
    expect(await fs.pathExists("/p/sub")).toBe(true);
    await fs.writeFile("/p/new/c.txt", "C");
    expect(await fs.readDir("/p/new")).toEqual(["c.txt"]);
    await expect(fs.readFile("/nope")).rejects.toThrow(/ENOENT/);
    await expect(fs.readDir("/nope")).rejects.toThrow(/ENOENT/);
  });
});
