import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { z } from "zod";
import * as dto from "@ordo/contracts/dto";
import * as shared from "@ordo/contracts";
import { api, generate, output } from "../scripts/generate.mjs";

const schemas = api.components.schemas;
const operations = Object.values(api.paths).flatMap(Object.values);
const read = (file) => readFileSync(new URL("../../../docs/api/" + file, import.meta.url), "utf8");
function json(schema) {
  const { $schema, ...body } = z.toJSONSchema(schema);
  return body;
}

test("published DTOs match the checked-in OpenAPI source", () => {
  assert.equal(readFileSync(output, "utf8"), generate(), "Run pnpm --filter @ordo/contracts generate");
  assert.deepEqual(Object.keys(dto).sort(), Object.keys(schemas).map(name => name + "Schema").sort());
  assert.throws(() => generate({ Example: { type: "string", not: {} } }), /Unsupported not/);
});

// Compare the actual Zod output, expanding local refs and accounting for
// JSON Schema spelling differences and JavaScript safe integers.
function normalize(s) {
  if (s.$ref) return normalize(schemas[s.$ref.split("/").at(-1)]);
  const { writeOnly, description, ...shape } = s;
  if (Array.isArray(s.type)) return { anyOf: s.type.map(type => ({ type })) };
  if (s.properties) shape.properties = Object.fromEntries(
    Object.entries(s.properties).map(([k, v]) => [k, normalize(v)]));
  if (s.items) shape.items = normalize(s.items);
  if (s.anyOf) shape.anyOf = s.anyOf.map(normalize);
  if (s.additionalProperties) {
    shape.additionalProperties = normalize(s.additionalProperties);
    shape.propertyNames ??= { type: "string" }; // JSON object keys are strings.
  }
  if (s.required?.length) shape.required = [...s.required].sort();
  else delete shape.required;
  if (s.type === "integer") shape.maximum ??= Number.MAX_SAFE_INTEGER;
  if (s.const === true) shape.type = "boolean";
  if (s.format === "date") shape.pattern ??= json(shared.localDateSchema).pattern;
  if (s.allOf && s.allOf.length === 2) {
    const [format, constraint] = s.allOf;
    if (format.pattern === json(shared.utcInstantSchema).pattern) shape.format = "date-time";
    else if (format.pattern === json(z.uuid()).pattern) shape.format = "uuid";
    else assert.fail("Unexpected format");
    delete shape.allOf;
    shape.pattern = constraint.pattern;
  }
  return shape;
}

test("every compiled Zod DTO round-trips to its OpenAPI constraints", () => {
  for (const [name, schema] of Object.entries(schemas)) {
    assert.deepEqual(normalize(json(dto[name + "Schema"])), normalize(schema), name);
  }
});

test("health, JSON success envelopes, pagination and errors match all operations", () => {
  assert.deepEqual(api.servers, [{ url: "/api/v1" }]);
  assert.deepEqual(api.paths["/health"].get.responses[200].content["application/json"].schema,
    json(shared.healthResponseSchema));
  for (const op of operations) {
    const params = op.parameters ?? [];
    const paged = params.some(p => p.name === "cursor");
    assert.equal(paged, params.some(p => p.name === "limit"), op.operationId);
    for (const [code, response] of Object.entries(op.responses)) {
      const schema = response.content["application/json"]?.schema;
      if (!code.startsWith("2")) {
        assert.deepEqual(schema, { $ref: "#/components/schemas/Error" }, op.operationId);
      } else if (!schema) {
        assert.deepEqual(Object.keys(response.content), ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]);
      } else {
        const expected = json(paged ? shared.paginatedSchema(z.unknown()) : shared.successSchema(z.unknown()));
        if (paged) expected.properties.data.items = schema.properties.data.items;
        else expected.properties.data = schema.properties.data;
        assert.deepEqual(schema, expected, op.operationId);
      }
      if (response.headers?.ETag) assert.deepEqual(response.headers.ETag.schema, json(shared.entityTagSchema));
    }
  }
});

test("path IDs, page bounds, write headers and endpoint guard declarations agree", () => {
  const pages = json(shared.paginationQuerySchema).properties;
  const headers = { "If-Match": shared.entityTagSchema, "Idempotency-Key": shared.idempotencyKeySchema };
  for (const line of read("endpoints.md").split("\n").filter(line => line.startsWith("| `"))) {
    const [, route, , , mapping, guard] = line.split("|").map(s => s.trim());
    const [method, path] = route.slice(1, -1).split(" ");
    const op = api.paths[path][method.toLowerCase()];
    const params = op.parameters ?? [];
    const [request, output] = mapping.split(" → ");
    const fields = request.split(", ");
    const input = fields.pop();
    for (const name of fields.flatMap(field => field.split(" + "))) {
      assert(params.some(p => p.in === "query" && p.name === name && p.required), route);
    }
    const ref = (name) => {
      assert(Object.hasOwn(dto, name + "Schema"), name);
      return { $ref: "#/components/schemas/" + name };
    };
    assert.deepEqual(op.requestBody?.content["application/json"].schema, input === "-" ? undefined : ref(input), route);
    const success = op.responses[200] ?? op.responses[201];
    if (path !== "/health" && output !== "XLSX") {
      const data = success.content["application/json"].schema.properties.data;
      const expected = output.endsWith("[]") ? { type: "array", items: ref(output.slice(0, -2)) } : ref(output);
      assert.deepEqual(data, expected, route);
    }
    const actual = params.filter(p => p.in === "header").map(p => p.name).sort();
    assert.deepEqual(actual, guard === "—" ? [] : guard.split(", ").sort(), route);
    for (const p of params) {
      if (p.in === "path" && p.name.endsWith("Id")) assert.deepEqual(p.schema, json(shared.idSchema), route);
      if (p.in === "header") {
        assert.equal(p.required, true);
        assert.deepEqual(p.schema, json(headers[p.name]), route);
      }
      if (p.in === "query" && Object.hasOwn(pages, p.name)) {
        assert.equal(p.required, false);
        assert.deepEqual(p.schema, pages[p.name], route);
      }
    }
  }
});

test("all public errors map to the same status and survive client parsing", () => {
  const catalog = {};
  for (const [, status, codes] of read("errors.md").matchAll(/^\| (\d{3}) \| ([A-Z_ /]+) \|/gm)) {
    for (const code of codes.split(" / ")) catalog[code] = Number(status);
  }
  assert.deepEqual(shared.errorStatus, catalog);
  assert.deepEqual(schemas.Error.properties.error.properties.requestId, json(shared.requestIdSchema));
  assert.deepEqual([...schemas.Error.properties.error.properties.code.enum].sort(), Object.keys(catalog).sort());
  for (const [code, status] of Object.entries(catalog)) {
    const error = { code, messageKey: "errors." + code, requestId: crypto.randomUUID() };
    const body = shared.errorResponseSchema.parse({ error });
    assert.deepEqual(dto.ErrorSchema.parse(body), body);
    assert.deepEqual(shared.parseApiError(status, body), error);
  }
});

test("cursor and limit boundaries hold for both query and response", () => {
  const page = shared.paginatedSchema(shared.idSchema);
  for (const size of [0, 1, 1024, 1025, 2048, 2049]) {
    const cursor = "x".repeat(size);
    const valid = size >= 1 && size <= 2048;
    assert.equal(shared.paginationQuerySchema.safeParse({ cursor }).success, valid);
    assert.equal(page.safeParse({ data: [], meta: { nextCursor: cursor } }).success, valid);
  }
  assert.equal(page.safeParse({ data: [], meta: { nextCursor: null } }).success, true);
  for (const limit of ["1", "100"]) assert.equal(shared.paginationQuerySchema.parse({ limit }).limit, Number(limit));
  for (const limit of ["0", "101", "1e2", "01"]) assert.equal(shared.paginationQuerySchema.safeParse({ limit }).success, false);
});

test("strict DTOs enforce nested refs, uniqueness, nullable fields and client input boundaries", () => {
  const employee = { displayName: "Example", storeIds: ["store-a"] };
  assert.deepEqual(dto.EmployeeCreateSchema.parse(employee), employee);
  assert.equal(dto.EmployeeCreateSchema.safeParse({ ...employee, storeIds: ["a", "a"] }).success, false);
  assert.equal(dto.EmployeeCreateSchema.safeParse({ ...employee, username: "assigned" }).success, false);
  assert.equal(dto.ClockInSchema.safeParse({ storeId: "a", occurredAt: "2026-12-15T12:00:00Z" }).success, false);
  assert.equal(dto.ClosingActionSchema.safeParse({ expectedRevisionId: null }).success, true);
  assert.equal(dto.ClosingActionSchema.safeParse({}).success, false);
  const window = { type: "PARTIAL", windows: [{ startMinute: 600, endMinute: 840 }] };
  assert.equal(dto.AvailabilityDaySchema.safeParse(window).success, true);
  assert.equal(dto.AvailabilityDaySchema.safeParse({ ...window, windows: [{ startMinute: 600 }] }).success, false);
  assert.equal(dto.PublicationInputSchema.safeParse({ dateFrom: "2026-12-14", dateTo: "2026-12-20" }).success, false);
});
