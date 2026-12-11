import { describe, expect, it } from "vitest";
import { applyCase, camelCase, constantCase, kebabCase, pascalCase, snakeCase, splitWords } from "./case.js";

describe("splitWords", () => {
  it.each([
    ["user id", ["user", "id"]],
    ["userId", ["user", "Id"]],
    ["HTTPServer", ["HTTP", "Server"]],
    ["IOStream", ["IO", "Stream"]],
    ["created_at", ["created", "at"]],
    ["version2Name", ["version", "2", "Name"]],
    ["--a--b--", ["a", "b"]],
    ["", []],
  ])("%s", (input, expected) => {
    expect(splitWords(input)).toEqual(expected);
  });
});

describe("case styles", () => {
  it("pascal", () => {
    expect(pascalCase("user id")).toBe("UserId");
    expect(pascalCase("HTTPServer")).toBe("HttpServer");
    expect(pascalCase("IOStream")).toBe("IOStream");
    expect(pascalCase("2fa code")).toBe("_2FaCode");
  });
  it("camel", () => {
    expect(camelCase("User Id")).toBe("userId");
    expect(camelCase("HTTPServer")).toBe("httpServer");
  });
  it("snake / kebab / constant", () => {
    expect(snakeCase("IOStream")).toBe("io_stream");
    expect(kebabCase("createdAt")).toBe("created-at");
    expect(constantCase("createdAt")).toBe("CREATED_AT");
  });
  it("applyCase preserve", () => {
    expect(applyCase("my-Name", "preserve")).toBe("my-Name");
    expect(applyCase("my-Name", "pascal")).toBe("MyName");
  });
});
