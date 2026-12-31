import {
  healthResponseSchema,
  paginatedSchema,
  parseApiError,
  successSchema,
  type ErrorCode,
} from "@ordo/contracts";
import {
  EmployeeSchema,
  LinkIssuedSchema,
  type EmployeeCreate,
  AckSchema,
  MeSchema,
  StoreSchema,
  type Store,
} from "@ordo/contracts/dto";
import type { z } from "zod";

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code?: ErrorCode,
    readonly requestId?: string,
  ) {
    super(code ?? "Request failed");
  }
}

export type Endpoint =
  | `/api/v1/me/attendance${string}`
  | `/api/v1/me/correction-requests${string}`
  | `/api/v1/me/work-sessions?${string}`
  | "/api/auth/sign-in/username"
  | "/api/v1/health"
  | `/api/v1/stores${string}`
  | "/api/auth/sign-out"
  | `/api/v1/employees${string}`
  | `/api/v1/users/${string}/invitations`
  | `/api/v1/me/schedule?${string}`
  | "/api/v1/me"
  | "/api/v1/invitations/redeem"
  | "/api/v1/password-resets/confirm";

export async function request(
  path: Endpoint,
  body?: unknown,
  signal?: AbortSignal,
  key?: string,
  write?: { method: "PUT" | "DELETE" | "POST"; etag: string },
) {
  const response = await fetch(path, {
    method: write?.method ?? (body === undefined ? "GET" : "POST"),
    mode: "same-origin",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(write ? { "If-Match": write.etag } : {}),
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const error = parseApiError(response.status, await response.json().catch(() => null));
    throw new ApiFailure(response.status, error?.code, error?.requestId);
  }
  return response;
}

export async function read<T>(response: Response, schema: z.ZodType<T>) {
  const result = schema.safeParse(await response.json().catch(() => null));
  if (!result.success) throw new ApiFailure(response.status);
  return result.data;
}

export async function health() {
  const response = await request("/api/v1/health");
  return read(response, healthResponseSchema);
}

export async function currentUser(signal?: AbortSignal) {
  return (await read(await request("/api/v1/me", undefined, signal), successSchema(MeSchema))).data;
}

export async function redeem(
  mode: "invite" | "reset",
  body: { token: string; password: string; username?: string },
) {
  const endpoint = mode === "invite" ? "/api/v1/invitations/redeem" : "/api/v1/password-resets/confirm";
  await read(await request(endpoint, body), successSchema(AckSchema));
}

export async function listStores(signal: AbortSignal) {
  const result: Store[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const suffix: string = cursor ? "?" + new URLSearchParams({ cursor }) : "";
    const response = await request(`/api/v1/stores${suffix}`, undefined, signal);
    const page = await read(response, paginatedSchema(StoreSchema));
    result.push(...page.data);
    cursor = page.meta.nextCursor;
    if (cursor && seen.has(cursor)) throw new ApiFailure(200);
    if (cursor) seen.add(cursor);
  } while (cursor);
  return result;
}

export async function registerEmployee(input: EmployeeCreate, key: string) {
  const response = await request("/api/v1/employees", input, undefined, key);
  return (await read(response, successSchema(EmployeeSchema))).data;
}
export async function issueLink(userId: string) {
  const response = await request(`/api/v1/users/${encodeURIComponent(userId)}/invitations`, {});
  const link = (await read(response, successSchema(LinkIssuedSchema))).data;
  const url = new URL(link.url);
  if (url.origin !== location.origin || url.pathname !== "/invite" || !url.hash.startsWith("#token="))
    throw new ApiFailure(200);
  return link;
}
export async function employees(storeId: string | undefined, cursor: string | null, signal: AbortSignal) {
  const params = new URLSearchParams();
  if (storeId) params.set("storeId", storeId);
  if (cursor) params.set("cursor", cursor);
  return read(
    await request(`/api/v1/employees?${params}`, undefined, signal),
    paginatedSchema(EmployeeSchema),
  );
}
