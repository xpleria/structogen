import { describe, expect, it } from "vitest";
import type { PropertyDefinition, TypeDefinition, TypeRef } from "@xpleria/structogen-common";
import { buildRenderContext, buildTypeView, buildTypeViews, collectNamedRefs, enumIdentifier, type TemplateSetManifest } from "../index.js";

const manifest: TemplateSetManifest = {
  name: "demo",
  displayName: "Demo",
  fileExtension: ".dm",
  newline: "lf",
  options: {},
  naming: { type: "pascal", property: "camel", enumMember: "constant", file: "snake" },
  reservedWords: ["class", "VALUE"],
  escapeIdentifier: "@{{ name }}",
  typeMap: { string: "string", integer: "int", "string:date-time": "DateTime", any: "object" },
  typeExpressions: { named: "{{ name }}", array: "List<{{ items }}>", map: "Map<{{ values }}>", nullable: "{{ type }}?" },
  outputs: [],
};

const prim = (name: "string" | "integer", format?: string): TypeRef => ({ kind: "primitive", name, ...(format ? { format } : {}) });
const prop = (name: string, type: TypeRef, extra: Partial<PropertyDefinition> = {}): PropertyDefinition => ({
  name,
  type,
  required: true,
  nullable: false,
  ...extra,
});
const object = (name: string, properties: PropertyDefinition[]): TypeDefinition => ({
  name,
  kind: "object",
  properties,
  source: "/proj/schemas/a.json",
  pointer: "",
  isRoot: true,
});
const relativeSource = (s: string) => s.replace("/proj/", "");

describe("buildTypeView", () => {
  it("exposes reference filenames and matching enum default identifiers", () => {
    const status: TypeDefinition = { ...object("order status", []), kind: "enum", enumValues: ["in-progress", "done"] };
    const order = object("Order", [prop("status", { kind: "named", name: "order status" }, { default: "in-progress" }), prop("other", { kind: "named", name: "order status" }, { default: "missing" })]);
    const [view] = buildTypeViews([order, status], { manifest });
    expect(view.references).toEqual([{ name: "OrderStatus", file: "order_status", kind: "enum" }]);
    expect(view.properties[0].defaultEnumMember).toBe("IN_PROGRESS");
    expect(view.properties[1].defaultEnumMember).toBeUndefined();
  });
  const def = object("user profile", [
    prop("first-name", prim("string")),
    prop("class", prim("string")),
    prop("created", prim("string", "date-time"), { description: "when", deprecated: true }),
    prop("friends", { kind: "array", items: { kind: "named", name: "user profile" } }),
    prop("byId", { kind: "map", values: { kind: "array", items: { kind: "named", name: "address_book" } } }),
    prop("kind", { kind: "named", name: "Kind" }, { required: false }),
    prop("kind2", { kind: "named", name: "Kind" }),
  ]);
  const view = buildTypeView(def, { manifest, relativeSource });

  it("names follow manifest naming plus all styles", () => {
    expect(view.name).toBe("user profile");
    expect(view.names).toEqual({
      type: "UserProfile",
      file: "user_profile",
      pascal: "UserProfile",
      camel: "userProfile",
      snake: "user_profile",
      kebab: "user-profile",
      constant: "USER_PROFILE",
    });
    expect(view.source).toBe("schemas/a.json");
    expect(view.isRoot).toBe(true);
    expect(view.values).toEqual([]);
  });

  it("property identifiers are cased then escaped; types mapped", () => {
    const [first, cls, created, friends, byId] = view.properties;
    expect(first.identifier).toBe("firstName");
    expect(cls.identifier).toBe("@class");
    expect(created).toMatchObject({ type: "DateTime", baseType: "DateTime", format: "date-time", description: "when", deprecated: true });
    expect(friends).toMatchObject({ type: "List<UserProfile>", isArray: true, isMap: false, isNamed: false });
    expect(byId).toMatchObject({ type: "Map<List<AddressBook>>", isMap: true });
    expect(view.properties[5]).toMatchObject({ isNamed: true, typeRef: { kind: "named", name: "Kind" } });
    expect(first.deprecated).toBe(false);
    expect("description" in first).toBe(false);
  });

  it("imports: cased, deduped, sorted, excluding itself, including nested refs", () => {
    expect(view.imports).toEqual(["AddressBook", "Kind"]);
  });

  it("nullable: explicit nullable wraps; optionalAsNullable wraps only non-required", () => {
    const d = object("T", [prop("a", prim("string"), { nullable: true }), prop("b", prim("integer"), { required: false }), prop("c", prim("integer"))]);
    const plain = buildTypeView(d, { manifest });
    expect(plain.properties.map((p) => p.type)).toEqual(["string?", "int", "int"]);
    expect(plain.properties[0].baseType).toBe("string");
    const opt = buildTypeView(d, { manifest, optionalAsNullable: true });
    expect(opt.properties.map((p) => p.type)).toEqual(["string?", "int?", "int"]);
    expect(opt.properties[1].nullable).toBe(false);
  });

  it("collectNamedRefs walks arrays and maps", () => {
    expect(collectNamedRefs({ kind: "map", values: { kind: "array", items: { kind: "named", name: "X" } } })).toEqual(["X"]);
    expect(collectNamedRefs(prim("string"))).toEqual([]);
  });
});

describe("enum values", () => {
  const def: TypeDefinition = {
    name: "Status",
    kind: "enum",
    properties: [],
    enumValues: ["active", "in-progress", "", 1, 42, "2fa", "!!!", "value"],
    enumBase: "string",
    source: "/proj/a.json",
    pointer: "/$defs/Status",
    isRoot: false,
  };

  it("builds identifiers with member naming, Value/Empty prefixes and escaping", () => {
    const view = buildTypeView(def, { manifest });
    expect(view.values.map((v) => v.identifier)).toEqual([
      "ACTIVE",
      "IN_PROGRESS",
      "EMPTY",
      "VALUE_1",
      "VALUE_42",
      "VALUE_2_FA",
      "@VALUE",
      "@VALUE2",
    ]);
    expect(view.values[0]).toEqual({ value: "active", identifier: "ACTIVE", isString: true });
    expect(view.values[3]).toMatchObject({ value: 1, isString: false });
  });

  it("with pascal naming: 1 -> Value1, '' -> Empty", () => {
    const m = { ...manifest, naming: { ...manifest.naming, enumMember: "pascal" as const } };
    expect(enumIdentifier(1, m)).toBe("Value1");
    expect(enumIdentifier("", m)).toBe("Empty");
    expect(enumIdentifier("in-progress", m)).toBe("InProgress");
  });
});

describe("buildRenderContext", () => {
  it("has the §6 shape and contains no absolute paths", () => {
    const view = buildTypeView(object("User", [prop("id", prim("integer"))]), { manifest, relativeSource });
    const ctx = buildRenderContext({
      version: "1.2.3",
      manifest,
      options: { namespace: "A" },
      target: { name: "demo", outputDir: "generated/demo" },
      schema: { source: "schemas/a.json", rootType: "User" },
      type: view,
      types: [view],
      header: "H",
    });
    expect(Object.keys(ctx)).toEqual(["structogen", "set", "options", "target", "schema", "type", "types", "header"]);
    expect(ctx.set).toEqual({ name: "demo", displayName: "Demo", fileExtension: ".dm" });
    expect(ctx.structogen).toEqual({ version: "1.2.3" });
    expect(JSON.stringify(ctx)).not.toContain("/proj");
  });
});
