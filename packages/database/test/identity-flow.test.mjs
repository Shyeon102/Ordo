import { beforeEach, expect, it } from "vitest";
import { hashPassword } from "better-auth/crypto";
import { createIdentityApi } from "../../../apps/api/dist/identity.js";
import { db, migrate, run, stmt, scalar } from "./db";

const origin = "https://ordo.invalid";
const credentials = { username: "demo", password: crypto.randomUUID() };
const login = "/api/auth/sign-in/username";
let app;
function call(path, body, cookie = "", extra = {}) {
  return app.request(origin + path, {
    method: body ? "POST" : "GET",
    headers: {
      origin,
      cookie,
      "content-type": "application/json",
      "cf-connecting-ip": "192.0.2.1",
      ...extra,
    },
    body: JSON.stringify(body),
  });
}
async function signIn(input = credentials) {
  const result = await call(login, input);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ data: { ok: true } });
  expect(result.headers.get("cache-control")).toBe("no-store");
  const cookies = result.headers.getSetCookie();
  expect(cookies.some((line) => line.includes("Secure") && line.includes("HttpOnly"))).toBe(true);
  return cookies.map((line) => line.split(";")[0]).join("; ");
}

beforeEach(async () => {
  await migrate();
  app = createIdentityApi({
    db,
    origin,
    invitationTtlMs: 60000,
    secret: crypto.randomUUID() + crypto.randomUUID(),
  });
  await db.batch([
    stmt("INSERT INTO organizations VALUES('o','Demo','ACTIVE',0,0)"),
    stmt(
      "INSERT INTO user(id,name,username,email,createdAt,updatedAt) VALUES('auth','Demo','demo','demo@ordo.invalid',0,0)",
    ),
    stmt(
      "INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES ('c','auth','credential','auth',?,0,0)",
      await hashPassword(credentials.password),
    ),
    stmt(
      "INSERT INTO users(id,organization_id,auth_user_id,display_name,status,created_at,updated_at) VALUES('u','o','auth','Demo','ACTIVE',0,0)",
    ),
    ...["a", "b", "c"].map((id) =>
      stmt("INSERT INTO stores(id,organization_id,name,created_at,updated_at) VALUES(?,'o',?,0,0)", id, id),
    ),
    stmt(
      "INSERT INTO permission_templates(id,organization_id,name,created_by,created_at,updated_at) VALUES('t','o','Demo','u',0,0)",
    ),
    stmt(
      "INSERT INTO admin_profiles(id,organization_id,user_id,permission_template_id,created_at,updated_at) VALUES('p','o','u','t',0,0)",
    ),
    stmt("INSERT INTO admin_store_assignments VALUES('o','p','a')"),
    stmt(
      "INSERT INTO template_permissions VALUES('o','t','store.read'),('o','t','employee.read'),('o','t','employee.create')",
    ),
    stmt(
      "INSERT INTO admin_permission_overrides VALUES('o','p','employee.read','DENY','u',0),('o','p','employee.invite','ALLOW','u',0)",
    ),
    stmt(
      "INSERT INTO employee_profiles(id,organization_id,user_id,color,created_at,updated_at) VALUES('e','o','u','#abcdef',0,0)",
    ),
    stmt("INSERT INTO employee_store_assignments VALUES('o','e','b','ACTIVE','u',0,0)"),
  ]);
});

it("requires same-origin username login and restricts native endpoints", async () => {
  expect((await call(login, credentials, "", { origin: "https://other.invalid" })).status).toBe(403);
  expect((await call("/api/v1/me")).status).toBe(401);
  for (const path of ["sign-up/email", "sign-in/email", "admin/create-user", "request-password-reset"])
    expect((await call("/api/auth/" + path, {})).status).toBe(404);
  expect(await scalar("SELECT COUNT(*) FROM session")).toBe(0);
  const cookie = await signIn();
  expect((await call("/api/auth/sign-out", {}, cookie)).status).toBe(200);
  expect((await call("/api/v1/me", undefined, cookie)).status).toBe(401);
});

it("reads effective grants and independent scopes on every request", async () => {
  const cookie = await signIn();
  const get = async (path) => (await call("/api/v1/" + path, undefined, cookie)).json();
  const { data } = await get("me");
  expect(data).toMatchObject({
    userId: "u",
    adminId: "p",
    employeeId: "e",
    adminStoreScope: { allStores: false, storeIds: ["a"] },
    employeeStoreIds: ["b"],
  });
  expect(data.permissions.sort()).toEqual(["employee.create", "employee.invite", "store.read"]);
  const page = await get("stores?limit=1");
  expect(page.meta.nextCursor).toBe("a");
  expect((await get("stores?cursor=a")).data.map((s) => s.id)).toEqual(["b"]);
  await run("UPDATE admin_profiles SET status='INACTIVE'");
  expect((await get("me")).data.permissions).toEqual([]);
  expect((await get("stores")).data.map((s) => s.id)).toEqual(["b"]);
  await run("UPDATE users SET status='SUSPENDED'");
  expect((await call("/api/v1/me", undefined, cookie)).status).toBe(401);
});

it("limits unsuccessful login and gives the same error for unknown and incorrect credentials", async () => {
  const attempts = [];
  for (let i = 0; i < 5; i++) {
    const result = await call(login, {
      username: i === 0 ? "unknown" : "demo",
      password: crypto.randomUUID(),
    });
    attempts.push([result.status, (await result.json()).error.code]);
  }
  expect(attempts.slice(0, 2)).toEqual([
    [401, "AUTH_REQUIRED"],
    [401, "AUTH_REQUIRED"],
  ]);
  expect(attempts).toContainEqual([429, "RATE_LIMITED"]);
  expect(await scalar("SELECT COUNT(*) FROM session")).toBe(0);
});

it("keeps all-store visibility inside the owner's organization", async () => {
  await run("UPDATE users SET is_super_admin=1 WHERE id='u'");
  await run("INSERT INTO organizations VALUES('outside','Outside','ACTIVE',0,0)");
  await run(
    "INSERT INTO stores(id,organization_id,name,created_at,updated_at) VALUES('private','outside','Other',0,0)",
  );
  const cookie = await signIn();
  const result = await call("/api/v1/stores", undefined, cookie);
  expect((await result.json()).data.map((s) => s.id)).toEqual(["a", "b", "c"]);
});

const register = (cookie, key = crypto.randomUUID(), changes = {}) =>
  call(
    "/api/v1/employees",
    {
      displayName: "Synthetic employee",
      storeIds: ["a"],
      contract: { weeklyMinutes: 1200, effectiveFrom: "2026-01-01" },
      ...changes,
    },
    cookie,
    { "Idempotency-Key": key },
  );
const issue = (cookie, userId) => call("/api/v1/users/" + userId + "/invitations", {}, cookie);
async function invite(cookie, userId) {
  const result = await issue(cookie, userId);
  expect(result.status).toBe(201);
  const link = new URL((await result.json()).data.url);
  expect(link.origin + link.pathname).toBe(origin + "/invite");
  expect(link.search).toBe("");
  return new URLSearchParams(link.hash.slice(1)).get("token");
}
const newUser = { username: "new_staff", password: crypto.randomUUID() };
const redeem = (token, username = newUser.username) =>
  call("/api/v1/invitations/redeem", { ...newUser, username, token });

it("registers once, rotates the invitation and activates a new employee", async () => {
  const cookie = await signIn();
  const key = crypto.randomUUID();
  const saved = await register(cookie, key);
  expect(saved.status).toBe(201);
  const { data } = await saved.json();
  expect((await (await register(cookie, key)).json()).data).toEqual(data);
  expect((await register(cookie, key, { displayName: "Changed" })).status).toBe(409);
  expect(await scalar("SELECT COUNT(*) FROM contract_hours")).toBe(1);
  const first = await invite(cookie, data.userId);
  const token = await invite(cookie, data.userId);
  expect((await redeem(first)).status).toBe(401);
  expect((await (await redeem(token, "DEMO")).json()).error.code).toBe("USERNAME_CONFLICT");
  expect(await scalar("SELECT COUNT(*) FROM invitation WHERE usedAt IS NOT NULL")).toBe(0);
  expect((await redeem(token)).status).toBe(200);
  expect((await redeem(token)).status).toBe(401);
  expect((await issue(cookie, data.userId)).status).toBe(404);
  const employee = await signIn(newUser);
  const me = await call("/api/v1/me", undefined, employee);
  expect((await me.json()).data).toMatchObject({
    employeeId: data.id,
    adminId: null,
    employeeStoreIds: ["a"],
    permissions: [],
  });
  expect((await register(employee)).status).toBe(403);
  expect(await scalar("SELECT COUNT(*) FROM audit_logs WHERE entity_id=?", data.userId)).toBe(4);
  expect(await scalar("SELECT COUNT(*) FROM idempotency_keys WHERE instr(response_json,?)>0", token)).toBe(0);
});

it("denies borrowed scope on create, reissue and replay", async () => {
  const cookie = await signIn(),
    key = crypto.randomUUID();
  expect((await register(cookie, key, { storeIds: ["a", "b"] })).status).toBe(404);
  expect(await scalar("SELECT COUNT(*) FROM employee_profiles")).toBe(1);
  const { data } = await (await register(cookie, key)).json();
  await run("INSERT INTO employee_store_assignments VALUES('o',?,'b','ACTIVE','u',0,0)", data.id);
  expect((await issue(cookie, data.userId)).status).toBe(404);
  await run("DELETE FROM admin_store_assignments");
  expect((await register(cookie, key)).status).toBe(404);
  expect(await scalar("SELECT COUNT(*) FROM invitation")).toBe(0);
});

it("rejects expired links, injection of roles and missing expiry policy", async () => {
  const cookie = await signIn();
  const { data } = await (await register(cookie)).json();
  const token = await invite(cookie, data.userId);
  await run("UPDATE invitation SET expiresAt=1");
  expect((await redeem(token)).status).toBe(401);
  expect((await call("/api/v1/invitations/redeem", { ...newUser, token, role: "admin" })).status).toBe(422);
  app = createIdentityApi({ db, origin, secret: crypto.randomUUID() + crypto.randomUUID() });
  const second = await signIn();
  expect((await (await issue(second, data.userId)).json()).error.code).toBe("POLICY_UNRESOLVED");
});
it("limits token submissions before password work", async () => {
  for (let i = 0; i < 8; i++) expect((await redeem(crypto.randomUUID())).status).toBe(401);
  expect((await redeem(crypto.randomUUID())).status).toBe(429);
});
it("serializes concurrent employee registration and token consumption", async () => {
  const cookie = await signIn(),
    key = crypto.randomUUID();
  const results = await Promise.all([register(cookie, key), register(cookie, key)]);
  expect(results.map((r) => r.status)).toEqual([201, 201]);
  const { data } = await results[0].json();
  expect((await results[1].json()).data.id).toBe(data.id);
  const token = await invite(cookie, data.userId);
  const claims = await Promise.all([redeem(token), redeem(token)]);
  expect(claims.map((r) => r.status).sort()).toEqual([200, 401]);
  expect(await scalar("SELECT COUNT(*) FROM account")).toBe(2);
});

it("redacts other memberships from the current employee directory", async () => {
  const cookie = await signIn();
  const get = (path) => call("/api/v1/employees" + path, undefined, cookie);
  expect((await get("")).status).toBe(403);
  await run("DELETE FROM admin_permission_overrides WHERE permission_key='employee.read'");
  expect((await get("?storeId=b")).status).toBe(404);
  expect((await (await get("")).json()).data).toEqual([]);
  await run("INSERT INTO employee_store_assignments VALUES('o','e','a','ACTIVE','u',0,0)");
  await register(cookie);
  const page = await (await get("?storeId=a&limit=1")).json();
  expect(page.data).toHaveLength(1);
  const second = await (await get("?cursor=" + page.meta.nextCursor)).json();
  expect(second.data[0].storeIds).toEqual(["a"]);
  expect(second.meta.nextCursor).toBeNull();
});

const available = { type: "AVAILABLE", windows: [] };
const blocked = { type: "UNAVAILABLE", windows: [] };
const partial = {
  type: "PARTIAL",
  windows: [
    { startMinute: 0, endMinute: 60 },
    { startMinute: 600, endMinute: 1440 },
  ],
};
const day = "2026-12-01";
const week = (effectiveFrom = day, availability = available) => ({
  effectiveFrom,
  days: Array.from({ length: 7 }, (_, i) => ({ dayOfWeek: i + 1, availability })),
});
const recurring = "/recurring?asOf=" + day;
const range = "?dateFrom=" + day + "&dateTo=2026-12-03";
function availability(cookie, id = "e") {
  return async (path, input, tag, method = "PUT") => {
    const result = await app.request(origin + "/api/v1/employees/" + id + "/availability" + path, {
      method: input ? method : "GET",
      body: JSON.stringify(input),
      headers: { origin, cookie, "content-type": "application/json", ...(tag ? { "if-match": tag } : {}) },
    });
    return { status: result.status, tag: result.headers.get("etag"), ...(await result.json()) };
  };
}

it("restores recurring days after an inclusive exception, checks selectors and preserves future versions", async () => {
  const api = availability(await signIn());
  const empty = await api(range);
  expect(empty.data.map((d) => d.source)).toEqual(["UNSET", "UNSET", "UNSET"]);
  const tag = (await api(recurring)).tag;
  expect((await api("/recurring", week())).status).toBe(428);
  expect((await api("/recurring", week(), tag)).status).toBe(200);
  expect((await api("/recurring", week(), tag)).status).toBe(412);
  const future = "2026-12-03";
  const later = await api("/recurring?asOf=" + future);
  expect((await api("/recurring", week(future, blocked), later.tag)).status).toBe(200);
  const edited = await api("/recurring", week(day, partial), (await api(recurring)).tag);
  expect(edited.status).toBe(200);
  const base = await api(range);
  expect(base.data.map((d) => d.availability)).toEqual([partial, partial, blocked]);
  expect((await api("/overrides/" + day, { availability: blocked }, base.tag)).status).toBe(412);
  const saved = await api("/overrides" + range, { availability: available }, base.tag);
  expect(saved.status).toBe(200);
  expect((await api(range)).data.map((d) => d.source)).toEqual(["OVERRIDE", "OVERRIDE", "OVERRIDE"]);
  expect((await api("/overrides" + range, {}, saved.tag, "DELETE")).status).toBe(200);
  expect((await api(range)).data).toEqual(base.data);
  const page = await api(range + "&limit=1");
  expect((await api(range + "&cursor=" + page.meta.nextCursor)).data).toEqual(base.data.slice(1));
});

it("validates all windows, dates and unique weekdays before committing", async () => {
  const api = availability(await signIn());
  const tag = (await api(recurring)).tag;
  const duplicate = week();
  duplicate.days[1].dayOfWeek = 1;
  expect((await api("/recurring", duplicate, tag)).status).toBe(422);
  for (const invalid of [
    { type: "PARTIAL", windows: [] },
    { ...available, windows: partial.windows },
    { ...partial, windows: [...partial.windows, { startMinute: 59, endMinute: 62 }] },
  ]) {
    expect((await api("/recurring", week(day, invalid), tag)).status).toBe(422);
  }
  expect((await api("?dateFrom=2026-12-01&dateTo=2027-01-01")).status).toBe(422);
  expect((await api("?dateFrom=2026-12-02&dateTo=2026-12-01")).status).toBe(422);
  expect((await api(recurring)).tag).toBe(tag);
});

it("rolls back the full exception and audit when a middle date fails", async () => {
  const api = availability(await signIn());
  const tag = (await api(range)).tag;
  const saved = await api("/overrides" + range, { availability: partial }, tag);
  expect(saved.status).toBe(200);
  await run(
    "CREATE TRIGGER reject_test_day BEFORE INSERT ON availability_overrides WHEN NEW.local_date='2026-12-02' BEGIN SELECT RAISE(ABORT,'test_rollback'); END",
  );
  expect((await api("/overrides" + range, { availability: blocked }, saved.tag)).status).toBe(500);
  const result = await api(range);
  expect(result.tag).toBe(saved.tag);
  expect(result.data.map((d) => d.availability)).toEqual([partial, partial, partial]);
  expect(await scalar("SELECT count(*) FROM audit_logs")).toBe(1);
});

it("requires administrator permission, whole-store coverage and an audited reason", async () => {
  const cookie = await signIn();
  const { data } = await (await register(cookie)).json();
  const api = availability(cookie, data.id);
  expect((await api(range)).status).toBe(403);
  await run(
    "INSERT INTO template_permissions VALUES('o','t','availability.read'),('o','t','availability.update')",
  );
  const tag = (await api(range)).tag;
  const write = (reason) => api("/overrides" + range, { availability: partial, reason }, tag);
  expect((await write(" ")).status).toBe(422);
  expect((await write("Agreed")).status).toBe(200);
  expect(await scalar("SELECT reason FROM audit_logs WHERE entity_type='availability'")).toBe("Agreed");
  expect(await scalar("SELECT COUNT(*) FROM notifications WHERE user_id=?", data.userId)).toBe(1);
  await run("INSERT INTO employee_store_assignments VALUES('o',?,'b','ACTIVE','u',0,0)", data.id);
  expect((await api(range)).status).toBe(200);
  expect((await write("Agreed")).status).toBe(404);
});

it("reports overnight conflicts on the affected Paris day without changing the published assignment", async () => {
  const api = availability(await signIn());
  await run("INSERT INTO shifts VALUES('s','o','b','2026-12-01',NULL,NULL,'u',0,0)");
  await run(
    "INSERT INTO shift_revisions VALUES('r','o','s','e',NULL,'ASSIGNED',?,?,NULL,'u',0)",
    Date.parse("2026-12-01T22:30Z"),
    Date.parse("2026-12-02T00:30Z"),
  );
  await run("UPDATE shifts SET published_revision_id='r'");
  const date = "2026-12-02",
    selection = "?dateFrom=" + date + "&dateTo=" + date;
  const saved = await api("/overrides/" + date, { availability: partial }, (await api(selection)).tag);
  expect(saved.data.conflicts).toEqual([{ shiftId: "s", localDate: date, code: "AVAILABILITY_CONFLICT" }]);
  expect((await api("/overrides/" + date, {}, saved.tag, "DELETE")).data.conflicts[0].code).toBe(
    "AVAILABILITY_UNSET",
  );
  expect(await scalar("SELECT published_revision_id FROM shifts")).toBe("r");
});

it("splits actual Paris hours across DST gaps and repeated hours", async () => {
  const { localSegments } = await import("../../../apps/api/dist/availability.js");
  const starts = (date) =>
    [...localSegments(Date.parse(date + "T00:00Z"), Date.parse(date + "T03:00Z"))].map((s) => s.start);
  expect(starts("2026-03-29")).toEqual([60, 180, 240]);
  expect(starts("2026-10-25")).toEqual([120, 120, 180]);
});

it("commits one concurrent change, including exactly one audit", async () => {
  const api = availability(await signIn());
  const tag = (await api(range)).tag;
  const writes = await Promise.all(
    [partial, blocked].map((availability) => api("/overrides" + range, { availability }, tag)),
  );
  expect(writes.filter((w) => w.status === 200)).toHaveLength(1);
  expect([409, 412]).toContain(writes.find((w) => w.status !== 200).status);
  expect(await scalar("SELECT COUNT(*) FROM audit_logs")).toBe(1);
  const result = await api(range);
  expect(result.data.every((d) => d.availability.type === result.data[0].availability.type)).toBe(true);
});
