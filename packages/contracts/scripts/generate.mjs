import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const api = JSON.parse(readFileSync(new URL("../../../docs/api/openapi.json", import.meta.url)));
export const output = new URL("../src/dto.ts", import.meta.url);
const quote = JSON.stringify;

// Compile only the reviewed OpenAPI subset. Never silently drop new constraints.
export function generate(schemas = api.components.schemas) {
  const declarations = new Map();
  const visiting = new Set();

  function declare(name) {
    assert.match(name, /^[A-Z][A-Za-z0-9]*$/);
    assert(Object.hasOwn(schemas, name), "Unknown DTO " + name);
    assert(!visiting.has(name), "Circular reference " + name);
    if (!declarations.has(name)) {
      visiting.add(name);
      declarations.set(name, compile(schemas[name]));
      visiting.delete(name);
    }
    return name + "Schema";
  }

  function compile(schema, indent = "") {
    const { type, description, writeOnly, ...constraints } = schema;
    function allow(...keys) {
      for (const key of Object.keys(constraints)) {
        assert(keys.includes(key), "Unsupported " + key + " in " + quote(schema));
      }
    }
    const nested = (sub) => compile(sub, indent);
    if (type === undefined) {
      if (schema.$ref) {
        allow("$ref");
        assert.match(schema.$ref, /^#\/components\/schemas\//);
        return declare(schema.$ref.slice("#/components/schemas/".length));
      }
      if (schema.anyOf) {
        allow("anyOf");
        assert.equal(schema.anyOf.length, 2);
        assert.deepEqual(schema.anyOf[1], { type: "null" });
        return nested(schema.anyOf[0]) + ".nullable()";
      }
      allow("const");
      assert(Object.hasOwn(schema, "const"));
      return "z.literal(" + quote(schema.const) + ")";
    }
    if (Array.isArray(type)) {
      allow();
      return "z.union([" + type.map((t) => nested({ type: t })).join(", ") + "])";
    }
    if (type === "object") {
      if (schema.additionalProperties !== false) {
        allow("additionalProperties");
        return "z.record(z.string(), " + nested(schema.additionalProperties) + ")";
      }
      allow("properties", "required", "additionalProperties");
      const lines = Object.entries(schema.properties).map(([key, sub]) => {
        const optional = schema.required.includes(key) ? "" : ".optional()";
        return indent + "  " + quote(key) + ": " + compile(sub, indent + "  ") + optional + ",";
      });
      return "z.strictObject({\n" + lines.join("\n") + "\n" + indent + "})";
    }
    const bounds = (min, max) => {
      for (const n of [min, max]) assert(n === undefined || Number.isSafeInteger(n));
      return (min === undefined ? "" : ".min(" + min + ")") + (max === undefined ? "" : ".max(" + max + ")");
    };
    if (type === "array") {
      allow("items", "uniqueItems", "minItems", "maxItems");
      let expr = "z.array(" + nested(schema.items) + ")" + bounds(schema.minItems, schema.maxItems);
      if (schema.uniqueItems) {
        assert.equal(schema.items.type, "string");
        expr += ".refine(values => new Set(values).size === values.length).meta({ uniqueItems: true })";
      }
      return expr;
    }
    if (type === "integer") {
      allow("minimum", "maximum");
      return "z.int()" + bounds(schema.minimum, schema.maximum);
    }
    if (type === "string") {
      if (schema.enum) {
        allow("enum");
        return "z.enum(" + quote(schema.enum) + ")";
      }
      allow("format", "pattern", "minLength", "maxLength");
      const formats = { date: "z.iso.date()", "date-time": "z.iso.datetime()", uri: "z.url()", uuid: "z.uuid()" };
      if (schema.format) assert(Object.hasOwn(formats, schema.format), "Unknown format " + schema.format);
      const base = schema.format ? formats[schema.format] : "z.string()";
      const pattern = schema.pattern === undefined ? "" : ".regex(new RegExp(" + quote(schema.pattern) + "))";
      return base + bounds(schema.minLength, schema.maxLength) + pattern;
    }
    allow();
    assert(["number", "boolean", "null"].includes(type), "Unknown type " + type);
    return "z." + type + "()";
  }

  for (const name of Object.keys(schemas)) declare(name);
  const lines = ['// Generated from docs/api/openapi.json by pnpm --filter @ordo/contracts generate.',
    'import { z } from "zod";', ""];
  for (const [name, schema] of declarations) {
    lines.push("export const " + name + "Schema = " + schema + ";",
      "export type " + name + " = z.infer<typeof " + name + "Schema>;", "");
  }
  return lines.join("\n");
}

if (pathToFileURL(process.argv[1]).href === import.meta.url) writeFileSync(output, generate());
