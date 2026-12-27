import { errorStatus, parseApiError } from "@ordo/contracts";
import { expect, it, vi } from "vitest";
import { requireAccess, type AccessAdapter } from "../src/access.js";
import { createApi } from "../src/index.js";
import { ApiError } from "../src/errors.js";

const identity = { userId: "user", organizationId: "org" };
const session = {
  session: { userId: "auth", expiresAt: new Date("2099-01-01") },
  user: { id: "auth", role: "admin", banned: false },
};
const account = {
  ...identity, authUserId: "auth", userStatus: "ACTIVE", organizationStatus: "ACTIVE", banned: false,
};

function fixture() {
  const getSession = vi.fn<AccessAdapter["getSession"]>().mockResolvedValue(session);
  const findAccount = vi.fn<AccessAdapter["findAccount"]>().mockResolvedValue(account);
  const authorize = vi.fn<AccessAdapter["authorize"]>().mockResolvedValue({ inScope: true, permitted: true });
  const handler = vi.fn();
  const app = createApi().get("/api/v1/stores/:id", requireAccess({ getSession, findAccount, authorize }), (c) => {
    handler();
    return c.json(c.var.actor);
  });
  const request = () => app.request("/api/v1/stores/example?organizationId=other", {
    headers: { "X-User-Id": "forged", "X-Role": "admin", Cookie: "test=synthetic" },
  });
  return { getSession, findAccount, authorize, handler, request };
}

async function check(response: Response, code: keyof typeof errorStatus) {
  expect(response.status).toBe(errorStatus[code]);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.json();
  const error = { code, requestId: response.headers.get("x-request-id"), messageKey: "errors." + code };
  expect(body).toEqual({ error });
  expect(parseApiError(response.status, body)).toEqual(error);
}

it("passes only the server-resolved actor and checks revocation on each request", async () => {
  const f = fixture();
  const response = await f.request();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(identity);
  expect(f.getSession.mock.calls[0][0].headers.get("cookie")).toBe("test=synthetic");
  expect(f.findAccount).toHaveBeenCalledWith("auth");
  expect(f.authorize.mock.calls[0][0]).toEqual(identity);
  expect(new URL(f.authorize.mock.calls[0][1].url).pathname).toBe("/api/v1/stores/example");
  f.getSession.mockResolvedValue(null);
  await check(await f.request(), "AUTH_REQUIRED");
  expect(f.getSession).toHaveBeenCalledTimes(2);
  expect(f.handler).toHaveBeenCalledTimes(1);
});

it.each([
  null, {}, { ...session, user: { id: "other" } },
  { ...session, user: { ...session.user, banned: true } },
  { ...session, session: { ...session.session, expiresAt: new Date(0) } },
  { ...session, session: { ...session.session, expiresAt: "invalid" } },
])("denies absent, mismatched, banned or expired sessions %#", async (value) => {
  const f = fixture();
  f.getSession.mockResolvedValue(value);
  await check(await f.request(), "AUTH_REQUIRED");
  expect(f.findAccount).not.toHaveBeenCalled();
  expect(f.handler).not.toHaveBeenCalled();
});

it.each([
  null, { ...account, authUserId: "other" }, { ...account, banned: true },
  { ...account, userStatus: "INVITED" }, { ...account, userStatus: "SUSPENDED" },
  { ...account, organizationStatus: "INACTIVE" }, { ...account, userId: "" },
])("rejects unlinked or inactive identities %#", async (value) => {
  const f = fixture();
  f.findAccount.mockResolvedValue(value);
  await check(await f.request(), "AUTH_REQUIRED");
  expect(f.authorize).not.toHaveBeenCalled();
});

it.each([
  [false, true, "RESOURCE_NOT_FOUND"], [false, false, "RESOURCE_NOT_FOUND"], [true, false, "FORBIDDEN"],
] as const)("requires scope %s and permission %s regardless of role", async (inScope, permitted, code) => {
  const f = fixture();
  f.authorize.mockResolvedValue({ inScope, permitted });
  await check(await f.request(), code);
  expect(f.handler).not.toHaveBeenCalled();
});

it.each(["getSession", "findAccount", "authorize"] as const)("hides %s dependency failures", async (name) => {
  const f = fixture();
  f[name].mockRejectedValue(new Error("sensitive dependency message"));
  await check(await f.request(), "TEMPORARILY_UNAVAILABLE");
  expect(f.handler).not.toHaveBeenCalled();
});

it("does not forward adapter errors with arbitrary validation details", async () => {
  const f = fixture();
  f.getSession.mockRejectedValue(new ApiError("VALIDATION_FAILED", [{ field: "header", code: "unsafe" }]));
  await check(await f.request(), "TEMPORARILY_UNAVAILABLE");
});

it("preserves downstream errors", async () => {
  const app = createApi().get("/api/v1/probe", requireAccess(fixture()), () => {
    throw new ApiError("PERIOD_LOCKED");
  });
  await check(await app.request("/api/v1/probe"), "PERIOD_LOCKED");
});

it("projects only known error fields for every registered status and code", () => {
  for (const [code, status] of Object.entries(errorStatus)) {
    const error = { code, requestId: crypto.randomUUID(), messageKey: "errors." + code };
    const body = { error: { ...error, details: [{ message: "unsafe" }], stack: "unsafe" }, meta: {} };
    expect(parseApiError(status, body)).toEqual(error);
    expect(parseApiError(200, body)).toBeNull();
  }
});

it.each([null, "html", {}, { error: null }, { error: { code: "UNKNOWN", messageKey: "errors.UNKNOWN", requestId: crypto.randomUUID() } },
  { error: { code: "AUTH_REQUIRED", messageKey: "errors.FORBIDDEN", requestId: crypto.randomUUID() } },
  { error: { code: "AUTH_REQUIRED", messageKey: "errors.AUTH_REQUIRED", requestId: "untrusted" } },
])("rejects untrusted errors %#", (body) => {
  expect(parseApiError(401, body)).toBeNull();
});
