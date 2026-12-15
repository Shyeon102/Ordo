import { errorResponseSchema } from "@ordo/contracts";
import { expect, it, vi } from "vitest";
import { ApiError } from "../src/errors.js";
import { createApi } from "../src/index.js";
import { guardedWrite, resourceETag, type WriteAdapter } from "../src/write-guards.js";

const scope = {
  organizationId: "org", userId: "actor", resource: "schedule/store",
  selector: { from: "2026-12-14", to: "2026-12-20" },
};
const key = "test-request-0001";
const path = "/api/v1/test";
const tag = await resourceETag(scope, 1);

function command() {
  return {
    scope, operationId: "publish", targetPath: path, mode: "both" as const,
    headers: new Headers({ "If-Match": tag, "Idempotency-Key": key }),
    input: { shifts: [1, 2], options: { a: true, b: null } },
  };
}

function fixture() {
  let version = 1;
  const records = new Map<string, NonNullable<Awaited<ReturnType<WriteAdapter["lookup"]>>>>();
  const authorizeAndReadVersion = vi.fn(async () => version);
  const lookup = vi.fn<WriteAdapter["lookup"]>(async (id) => records.get(JSON.stringify(id)) ?? null);
  const commit = vi.fn<WriteAdapter["commit"]>(async (expected, receipt) => {
    if (version !== expected) return "conflict";
    const result = { status: 201 as const, body: { data: { version: ++version } } };
    if (receipt) {
      const { requestHash, ...id } = receipt;
      records.set(JSON.stringify(id), { requestHash, result });
    }
    return result;
  });
  return { adapter: { authorizeAndReadVersion, lookup, commit }, version: () => version };
}

function http(adapter: WriteAdapter) {
  return createApi().post(path, async (c) => {
    const result = await guardedWrite({
      ...command(), headers: c.req.raw.headers, input: await c.req.json(),
    }, adapter);
    if (result.etag) c.header("ETag", result.etag);
    return c.json(result.body, result.status);
  });
}

async function post(adapter: WriteAdapter, match?: string, requestKey?: string, body = "{}") {
  const headers = new Headers({ Origin: "http://localhost", "Content-Type": "application/json" });
  if (match !== undefined) headers.set("If-Match", match);
  if (requestKey !== undefined) headers.set("Idempotency-Key", requestKey);
  return http(adapter).request(path, { method: "POST", headers, body });
}

async function checkError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { error } = errorResponseSchema.parse(await response.json());
  expect(error).toEqual({ code, messageKey: "errors." + code, requestId: response.headers.get("x-request-id") });
}

it("binds validators to the actor, organization, resource, entire range and version", async () => {
  expect(tag).toMatch(/^"[0-9a-f]{64}"$/);
  expect(await resourceETag({ ...scope, selector: { to: scope.selector.to, from: scope.selector.from } }, 1)).toBe(tag);
  for (const change of [
    { userId: "other" }, { organizationId: "other" }, { resource: "other" },
    { selector: { ...scope.selector, to: "2026-12-21" } },
  ]) {
    expect(await resourceETag({ ...scope, ...change }, 1)).not.toBe(tag);
  }
  expect(await resourceETag(scope, 2)).not.toBe(tag);
});

it.each([
  [undefined, key, 428, "PRECONDITION_REQUIRED"],
  ['"old"', key, 412, "STALE_VERSION"],
  ["*", key, 400, "BAD_REQUEST"],
  ["W/" + tag, key, 400, "BAD_REQUEST"],
  [tag + ", " + tag, key, 400, "BAD_REQUEST"],
  ["unquoted", key, 400, "BAD_REQUEST"],
  [tag, undefined, 400, "BAD_REQUEST"],
  [tag, "short", 400, "BAD_REQUEST"],
] as const)("rejects invalid headers %s / %s", async (match, requestKey, status, code) => {
  const { adapter } = fixture();
  await checkError(await post(adapter, match, requestKey), status, code);
  expect(adapter.commit).not.toHaveBeenCalled();
});

it("replays the original success before stale checks and rejects changed intent", async () => {
  const { adapter } = fixture();
  const first = await post(adapter, tag, key, '{"a":{"x":1,"y":2},"b":[1,2]}');
  const retry = await post(adapter, tag, key, '{"b":[1,2], "a":{"y":2,"x":1}}');
  expect([first.status, retry.status]).toEqual([201, 201]);
  expect(await retry.json()).toEqual(await first.json());
  expect(retry.headers.get("x-request-id")).not.toBe(first.headers.get("x-request-id"));
  await checkError(await post(adapter, tag, key, '{"a":{"x":1,"y":2},"b":[2,1]}'), 409, "IDEMPOTENCY_KEY_REUSED");
  await checkError(await post(adapter, await resourceETag(scope, 2), key, '{"a":{"x":1,"y":2},"b":[1,2]}'), 409, "IDEMPOTENCY_KEY_REUSED");
  await checkError(await post(adapter, tag, key + "2"), 412, "STALE_VERSION");
  expect(adapter.commit).toHaveBeenCalledTimes(1);
});

it("denies revoked access before replay or header diagnostics", async () => {
  const { adapter } = fixture();
  await post(adapter, tag, key);
  adapter.authorizeAndReadVersion.mockRejectedValue(new ApiError("RESOURCE_NOT_FOUND"));
  await checkError(await post(adapter, tag, key), 404, "RESOURCE_NOT_FOUND");
  await checkError(await post(adapter), 404, "RESOURCE_NOT_FOUND");
  expect(adapter.lookup).toHaveBeenCalledTimes(1);
});

it("supports version-only writes and never uses a receipt for them", async () => {
  const { adapter } = fixture();
  const write = { ...command(), mode: "version" as const, headers: new Headers({ "If-Match": tag }) };
  await guardedWrite(write, adapter);
  await expect(guardedWrite(write, adapter)).rejects.toMatchObject({ code: "STALE_VERSION" });
  expect(adapter.lookup).not.toHaveBeenCalled();
  expect(adapter.commit).toHaveBeenCalledWith(1, null);
});

it("isolates idempotency-only commands by actor, org, operation, target and case-sensitive key", async () => {
  const { adapter, version } = fixture();
  const write = { ...command(), mode: "idempotent" as const, headers: new Headers({ "Idempotency-Key": key }) };
  await guardedWrite(write, adapter);
  await guardedWrite(write, adapter);
  for (const change of [
    { scope: { ...scope, userId: "other" } }, { scope: { ...scope, organizationId: "other" } },
    { operationId: "other" }, { targetPath: "/other" }, { headers: new Headers({ "Idempotency-Key": key.toUpperCase() }) },
  ]) await guardedWrite({ ...write, ...change }, adapter);
  expect(version()).toBe(7);
  await expect(guardedWrite({ ...write, scope: { ...scope, selector: null } }, adapter))
    .rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED" });
});

it.each(["same", "changed", "other-key", "revoked"])("resolves simultaneous commits (%s)", async (scenario) => {
  const { adapter, version } = fixture();
  // Force both requests past lookup and precondition checks before either commit.
  const commit = adapter.commit.getMockImplementation()!;
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { release = resolve; });
  adapter.commit.mockImplementation(async (...args) => {
    if (adapter.commit.mock.calls.length === 2) release();
    await ready;
    const result = await commit(...args);
    if (scenario === "revoked") adapter.authorizeAndReadVersion.mockRejectedValue(new ApiError("FORBIDDEN"));
    return result;
  });
  const results = await Promise.all([
    post(adapter, tag, key),
    post(adapter, tag, scenario === "other-key" ? key + "2" : key, scenario === "changed" ? '{"x":1}' : "{}"),
  ]);
  expect(version()).toBe(2);
  expect(adapter.commit).toHaveBeenCalledTimes(2);
  expect(adapter.authorizeAndReadVersion).toHaveBeenCalledTimes(3);
  const failure = results.find((r) => r.status !== 201);
  if (scenario === "same") {
    expect(failure).toBeUndefined();
    expect(await results[0].json()).toEqual(await results[1].json());
  } else if (scenario === "revoked") {
    await checkError(failure!, 403, "FORBIDDEN");
    expect(adapter.lookup).toHaveBeenCalledTimes(2);
  } else {
    await checkError(failure!, 409, scenario === "changed" ? "IDEMPOTENCY_KEY_REUSED" : "CONCURRENT_WRITE");
  }
});

it("does not retry or invent success when the commit outcome is unknown", async () => {
  const { adapter } = fixture();
  const failure = new Error("unknown outcome");
  adapter.commit.mockRejectedValue(failure);
  await expect(guardedWrite(command(), adapter)).rejects.toBe(failure);
  expect(adapter.commit).toHaveBeenCalledTimes(1);
  expect(adapter.lookup).toHaveBeenCalledTimes(1);
});

it("preserves a stored status, body and resource ETag on replay", async () => {
  const { adapter } = fixture();
  const nextTag = await resourceETag(scope, 2);
  const result = { status: 200 as const, body: { data: { version: 2 } }, etag: nextTag };
  adapter.commit.mockResolvedValue(result);
  const first = await post(adapter, tag, key);
  const receipt = adapter.commit.mock.calls[0][1]!;
  adapter.lookup.mockResolvedValue({ requestHash: receipt.requestHash, result });
  const retry = await post(adapter, tag, key);
  for (const response of [first, retry]) {
    expect(response.status).toBe(200);
    expect(response.headers.get("etag")).toBe(nextTag);
    expect(await response.json()).toEqual(result.body);
  }
  expect(adapter.commit).toHaveBeenCalledTimes(1);
});
