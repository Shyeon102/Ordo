import {
  errorResponseSchema,
  healthResponseSchema,
  idSchema,
  idempotencyHeadersSchema,
  paginationQuerySchema,
  paginatedSchema,
  revisionSchema,
} from "@ordo/contracts";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import app, { createApi } from "../src/index.js";
import { ApiError } from "../src/errors.js";
import { validate } from "../src/validate.js";

function testApi() {
  return createApi().post(
    "/api/v1/items/:id",
    validate("param", z.strictObject({ id: idSchema })),
    validate("query", paginationQuerySchema),
    validate("header", idempotencyHeadersSchema),
    validate("json", z.strictObject({ revision: revisionSchema })),
    (c) => c.json({
      id: c.req.valid("param").id,
      limit: c.req.valid("query").limit,
      key: c.req.valid("header")["idempotency-key"],
      revision: c.req.valid("json").revision,
    }),
  );
}

function post(body: string, query = "limit=20", mediaType = "application/json", key = "test-request-0001") {
  return testApi().request(`/api/v1/items/item-1?${query}`, {
    method: "POST",
    headers: { Origin: "http://localhost", "Content-Type": mediaType, "Idempotency-Key": key },
    body,
  });
}

async function readError(response: Response, status: number) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = errorResponseSchema.parse(await response.json());
  expect(body.error.requestId).toBe(response.headers.get("x-request-id"));
  return body.error;
}

it("serves the shared health response with a server-generated ID", async () => {
  const response = await app.request("/api/v1/health", {
    headers: { "X-Request-Id": "caller-controlled" },
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(z.uuidv4().safeParse(response.headers.get("x-request-id")).success).toBe(true);
  expect(healthResponseSchema.parse(await response.json())).toEqual({ data: { status: "ok" } });
});

it("passes parsed parameters, query, headers and JSON to the route", async () => {
  const response = await post('{"revision":0}', "limit=20", "application/vnd.ordo+json; charset=utf-8");
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ id: "item-1", limit: 20, key: "test-request-0001", revision: 0 });
});

it.each(["limit=1&limit=2", "limit=", "limit=1e2", "limit=101"])(
  "rejects invalid scalar query %s", async (query) => {
    const error = await readError(await post('{"revision":0}', query), 422);
    expect(error.code).toBe("VALIDATION_FAILED");
    expect(error.details?.[0].field).toBe("query");
  },
);

it("rejects a malformed idempotency key", async () => {
  const error = await readError(await post('{"revision":0}', "limit=20", "application/json", "two invalid keys"), 422);
  expect(error.details?.[0].field).toBe("header");
});

it("reports schema issues without reflecting unknown keys or input values", async () => {
  const error = await readError(await post('{"revision":"sensitive-value","private-key":true}'), 422);
  expect(error.code).toBe("VALIDATION_FAILED");
  expect(error.details).toEqual([
    { field: "json", code: "invalid_type" },
    { field: "json", code: "unrecognized_keys" },
  ]);
});

it.each(["{", ""])("rejects incomplete or empty JSON (%j)", async (body) => {
  const error = await readError(await post(body), 400);
  expect(error.code).toBe("INVALID_JSON");
});

it("rejects unsupported media types even when the body contains valid JSON", async () => {
  const error = await readError(await post('{"revision":0}', "limit=20", "text/plain"), 415);
  expect(error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
});

it.each(["/api/v1/missing", "/missing"])("normalizes missing routes (%s)", async (path) => {
  const error = await readError(await app.request(path), 404);
  expect(error.code).toBe("RESOURCE_NOT_FOUND");
});

it("maps an explicit API conflict", async () => {
  const response = await createApi().get("/api/v1/conflict", () => {
    throw new ApiError("CONFLICT");
  }).request("/api/v1/conflict");
  expect((await readError(response, 409)).code).toBe("CONFLICT");
});

it("returns a generic error and logs only the code and request ID on failure", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await createApi().get("/api/v1/fail", () => {
      throw new Error("sensitive-value");
    }).request("/api/v1/fail");
    const error = await readError(response, 500);
    expect(error).toEqual({
      code: "INTERNAL_ERROR",
      messageKey: "errors.INTERNAL_ERROR",
      requestId: response.headers.get("x-request-id"),
    });
    expect(log.mock.calls).toEqual([[{ code: error.code, requestId: error.requestId }]]);
  } finally {
    log.mockRestore();
  }
});

it("uses the v0.4 cursor envelope for empty and final pages", () => {
  const response = paginatedSchema(idSchema);
  expect(response.safeParse({ data: [], meta: { nextCursor: null } }).success).toBe(true);
  expect(response.safeParse({ data: [], page: { nextCursor: null } }).success).toBe(false);
});

it("rejects short idempotency keys before the handler runs", async () => {
  await readError(await post('{"revision":0}', "limit=20", "application/json", "short"), 422);
});

const origin = "https://ordo.invalid";
const probe = origin + "/api/auth/probe";
const limit = 1024 * 1024;

function probeApi() {
  return createApi().all("/api/auth/probe", async (c) => c.text(await c.req.raw.text()));
}

it.each(["", "null", "http://ordo.invalid", origin + ":444", origin + "/", origin + ".invalid"])(
  "rejects invalid Origin %j before cookie-free auth", async (value) => {
    const headers = new Headers({ "X-Forwarded-Host": "other.invalid" });
    if (value) headers.set("Origin", value);
    const response = await probeApi().request(probe, { method: "POST", headers });
    expect((await readError(response, 403)).code).toBe("ORIGIN_REJECTED");
  },
);

it.each(["PUT", "PATCH", "DELETE"])("protects %s with an existing cookie", async (method) => {
  const response = await probeApi().request(probe, { method, headers: { Cookie: "test=fixture" } });
  expect((await readError(response, 403)).code).toBe("ORIGIN_REJECTED");
});

it.each(["GET", "HEAD", "OPTIONS"])("does not require Origin for %s", async (method) => {
  expect((await probeApi().request(probe, { method })).status).toBe(200);
});

it("keeps unknown same-origin writes unregistered", async () => {
  await readError(await app.request(probe, { method: "POST", headers: { origin } }), 404);
});

it("preserves exactly 1 MiB for the raw handler", async () => {
  const body = "a".repeat(limit - 3) + "한";
  const response = await probeApi().request(probe, { method: "POST", headers: { origin }, body });
  expect(response.status).toBe(200);
  expect(await response.text()).toBe(body);
});

it("rejects an oversized declaration before parsing", async () => {
  const response = await probeApi().request(probe, {
    method: "POST", headers: { origin, "Content-Length": String(limit + 1) }, body: "{}",
  });
  expect((await readError(response, 413)).code).toBe("PAYLOAD_TOO_LARGE");
});

it.each([undefined, "1"])("counts streamed bytes with Content-Length %s", async (length) => {
  const headers = new Headers({ origin });
  if (length) headers.set("Content-Length", length);
  const cancel = vi.fn();
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(limit - 2));
      controller.enqueue(new TextEncoder().encode("한"));
    },
    cancel,
  });
  const init = { method: "POST", headers, body, duplex: "half" };
  const response = await probeApi().request(new Request(probe, init));
  expect((await readError(response, 413)).code).toBe("PAYLOAD_TOO_LARGE");
  expect(cancel).toHaveBeenCalledOnce();
});
