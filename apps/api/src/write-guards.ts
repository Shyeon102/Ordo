import { entityTagSchema, idempotencyKeySchema, revisionSchema } from "@ordo/contracts";
import { ApiError } from "./errors.js";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export type ResourceScope = {
  organizationId: string;
  userId: string;
  resource: string;
  selector: Json;
};

// Inputs are already validated JSON DTOs. Sort object keys, preserving array order.
function canonical(value: Json): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(
      (key) => JSON.stringify(key) + ":" + canonical(value[key]),
    ).join(",") + "}";
  }
  if (value === undefined || (typeof value === "number" && !Number.isFinite(value))) {
    throw new TypeError("Expected a JSON value");
  }
  return JSON.stringify(value);
}

async function digest(value: Json) {
  const bytes = new TextEncoder().encode(canonical(value));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function resourceETag(scope: ResourceScope, version: number) {
  const { organizationId, userId, resource, selector } = scope;
  const hash = await digest([organizationId, userId, resource, selector, revisionSchema.parse(version)]);
  return '"' + hash + '"';
}

type ReplayKey = Pick<ResourceScope, "organizationId" | "userId"> & {
  operation: string;
  requestKey: string;
};
type Receipt = ReplayKey & { requestHash: string };
type Success = { status: 200 | 201; body: Json; etag?: string };

export type Write = {
  scope: ResourceScope;
  headers: Headers;
  mode: "version" | "idempotent" | "both";
  operationId: string;
  targetPath: string;
  input: Json;
};

export type WriteAdapter = {
  // Read the organization version before authorizing this actor and target.
  // Throw on denial, including when re-checking after a race.
  authorizeAndReadVersion(scope: ResourceScope): Promise<number>;
  lookup(key: ReplayKey): Promise<{ requestHash: string; result: Success } | null>;
  // Atomically guard version, apply changes and store receipt + result.
  // Report conflict only after a confirmed rollback, never for an unknown outcome.
  commit(version: number, receipt: Receipt | null): Promise<Success | "conflict">;
};

async function replay(adapter: WriteAdapter, receipt: Receipt) {
  const { requestHash, ...key } = receipt;
  const prior = await adapter.lookup(key);
  if (!prior) return null;
  if (prior.requestHash !== requestHash) throw new ApiError("IDEMPOTENCY_KEY_REUSED");
  return prior.result;
}

export async function guardedWrite(write: Write, adapter: WriteAdapter): Promise<Success> {
  const { scope, headers, mode } = write;
  const version = revisionSchema.parse(await adapter.authorizeAndReadVersion(scope));
  const tag = mode === "idempotent" ? null : headers.get("If-Match");
  if (mode !== "idempotent") {
    if (tag === null) throw new ApiError("PRECONDITION_REQUIRED");
    if (!entityTagSchema.safeParse(tag).success) throw new ApiError("BAD_REQUEST");
  }

  let receipt: Receipt | null = null;
  if (mode !== "version") {
    const key = idempotencyKeySchema.safeParse(headers.get("Idempotency-Key"));
    if (!key.success) throw new ApiError("BAD_REQUEST");
    receipt = {
      organizationId: scope.organizationId,
      userId: scope.userId,
      operation: JSON.stringify([write.operationId, write.targetPath]),
      requestKey: key.data,
      requestHash: await digest([scope.resource, scope.selector, write.input, tag]),
    };
    const prior = await replay(adapter, receipt);
    if (prior) return prior;
  }
  if (tag !== null && tag !== await resourceETag(scope, version)) {
    throw new ApiError("STALE_VERSION");
  }

  const result = await adapter.commit(version, receipt);
  if (result !== "conflict") return result;

  await adapter.authorizeAndReadVersion(scope);
  if (receipt) {
    const winner = await replay(adapter, receipt);
    if (winner) return winner;
  }
  throw new ApiError("CONCURRENT_WRITE");
}
