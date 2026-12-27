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

const period = { dateFrom: "2036-12-01", dateTo: "2036-12-07" };
const weekQuery = "?" + new URLSearchParams(period);
const assignment = {
  employeeId: "e",
  startAt: "2036-12-01T22:00:00Z",
  endAt: "2036-12-02T01:00:00Z",
  note: "private",
  shiftTemplateId: null,
};
async function scheduleFixture() {
  const cookie = await signIn();
  const av = availability(cookie);
  async function setDays(value) {
    const r = await av("/overrides" + weekQuery, { availability: value }, (await av(weekQuery)).tag);
    expect(r.status).toBe(200);
  }
  async function api(path, body, tag, key, method = body ? "POST" : "GET") {
    const res = await app.request(origin + "/api/v1/" + (path.startsWith("me/") ? path : "stores/" + path), {
      method,
      headers: {
        origin,
        cookie,
        "content-type": "application/json",
        ...(tag ? { "if-match": tag } : {}),
        ...(key ? { "idempotency-key": key } : {}),
      },
      body: JSON.stringify(body),
    });
    return { status: res.status, tag: res.headers.get("etag"), ...(await res.json()) };
  }
  await run(
    "INSERT INTO template_permissions VALUES ('o','t','schedule.read'),('o','t','schedule.write'),('o','t','schedule.publish')",
  );
  await run("INSERT INTO employee_store_assignments VALUES ('o','e','a','ACTIVE','u',0,0)");
  await setDays(available);
  const create = (input = assignment, key = crypto.randomUUID()) => api("a/shifts", input, null, key);
  const list = () => api("a/schedule" + weekQuery);
  const check = async (tag, selection = period) =>
    api("a/schedule/publication-checks", selection, tag ?? (await list()).tag);
  const publish = (tag, validationToken, key = crypto.randomUUID()) =>
    api("a/schedule/publications", { ...period, validationToken }, tag, key);
  return { api, setDays, create, list, check, publish };
}
it("keeps notes and drafts private, seals publication, replays once and republishes cancellation", async () => {
  const { api, create, list, check, publish } = await scheduleFixture();
  const key = crypto.randomUUID();
  const first = await create(assignment, key);
  expect(first).toMatchObject({ status: 201, data: { localDate: period.dateFrom, published: null } });
  expect(await create(assignment, key)).toEqual(first);
  expect((await create({ ...assignment, note: null }, key)).status).toBe(409);
  expect((await api("me/schedule" + weekQuery)).data).toEqual([]);
  const { tag } = await list();
  expect((await check(tag, { ...period, dateTo: period.dateFrom })).status).toBe(412);
  const checked = await check(tag);
  expect(checked.status).toBe(200);
  expect(await scalar("SELECT COUNT(*) FROM schedule_publications")).toBe(0);
  expect((await publish(tag, "invalid")).status).toBe(409);
  const send = () => publish(tag, checked.data.validationToken, key);
  const live = await send();
  expect(live.status).toBe(201);
  expect(await send()).toEqual(live);
  expect(await scalar("SELECT COUNT(*) FROM notifications WHERE type='SCHEDULE_PUBLISHED'")).toBe(1);
  for (const path of ["me/schedule", "a/published-schedule"]) {
    const { data } = await api(path + weekQuery);
    expect(data).toHaveLength(1);
    expect(Object.keys(data[0]).sort()).toEqual([
      "color",
      "employeeId",
      "employeeName",
      "endAt",
      "id",
      "startAt",
      "storeId",
    ]);
  }
  expect((await check()).error.code).toBe("NO_DRAFT_CHANGES");
  const path = "a/shifts/" + first.data.id;
  const detail = await api(path);
  const changed = await api(path, { ...assignment, note: "edited" }, detail.tag, null, "PUT");
  expect(changed.data.published.note).toBe("private");
  expect((await api(path, undefined, detail.tag, null, "DELETE")).status).toBe(412);
  const cancelled = await api(path, undefined, changed.tag, null, "DELETE");
  expect(cancelled.data.draft.kind).toBe("CANCELLED");
  expect((await api("me/schedule" + weekQuery)).data).toHaveLength(1);
  const next = await list();
  expect((await publish(next.tag, (await check(next.tag)).data.validationToken)).status).toBe(201);
  expect((await api("me/schedule" + weekQuery)).data).toEqual([]);
  expect((await api("a/schedule/publications")).data).toHaveLength(2);
  expect(await scalar("SELECT COUNT(*) FROM shift_revisions")).toBe(3);
});
it("checks all overnight segments and rejects stale or no longer eligible plans", async () => {
  const { api, create, list, check, publish, setDays } = await scheduleFixture();
  await setDays(partial);
  expect((await create()).error.code).toBe("AVAILABILITY_CONFLICT");
  await setDays(available);
  expect((await create()).status).toBe(201);
  const { tag } = await list();
  const proof = (await check(tag)).data.validationToken;
  await setDays(blocked);
  expect((await publish(tag, proof)).status).toBe(412);
  expect((await check()).error.code).toBe("AVAILABILITY_CONFLICT");
  await setDays(available);
  const fresh = await list();
  const checked = await check(fresh.tag);
  // Simulate drift without a version bump to prove final validation runs independently.
  await run("UPDATE employee_store_assignments SET status='INACTIVE' WHERE store_id='a'");
  expect((await publish(fresh.tag, checked.data.validationToken)).error.code).toBe("MEMBERSHIP_CONFLICT");
  expect((await api("me/schedule" + weekQuery)).data).toEqual([]);
});

it("rejects hidden store conflicts, enforces permissions and keeps adjacent intervals legal", async () => {
  const { api, create, list, check } = await scheduleFixture();
  expect((await api("b/schedule" + weekQuery)).status).toBe(404);
  expect((await api("c/published-schedule" + weekQuery)).status).toBe(404);
  expect((await api("b/published-schedule" + weekQuery)).status).toBe(200);
  expect((await create({ ...assignment, startAt: assignment.endAt })).status).toBe(422);
  expect((await create({ ...assignment, shiftTemplateId: "not-in-store" })).status).toBe(404);
  expect(
    (await create({ ...assignment, startAt: "2036-12-11T12:00:00Z", endAt: "2036-12-11T14:00:00Z" })).error
      .code,
  ).toBe("AVAILABILITY_UNSET");
  const start = Date.parse(assignment.startAt);
  await run("INSERT INTO shifts VALUES('hidden','o','b','2036-12-01',NULL,NULL,'u',0,0)");
  await run(
    "INSERT INTO shift_revisions VALUES('hidden_rev','o','hidden','e',NULL,'ASSIGNED',?,?,NULL,'u',0)",
    start - 3600000,
    start + 1,
  );
  await run("UPDATE shifts SET published_revision_id='hidden_rev' WHERE id='hidden'");
  const denied = await create();
  expect(denied.error.code).toBe("SHIFT_OVERLAP");
  expect(JSON.stringify(denied)).not.toContain("hidden");
  const adjacent = await create({ ...assignment, startAt: new Date(start + 1).toISOString() });
  expect(adjacent.status).toBe(201);
  expect((await create()).error.code).toBe("SHIFT_OVERLAP");
  await run("DELETE FROM template_permissions WHERE permission_key='schedule.publish'");
  expect((await check()).status).toBe(403);
  await run("DELETE FROM template_permissions WHERE permission_key='schedule.read'");
  expect((await list()).status).toBe(403);
});
it("rolls back publication metadata, notifications, pointers and receipts together on late failure", async () => {
  const { create, list, check, publish, api } = await scheduleFixture();
  await run("INSERT INTO notification_preferences VALUES('o','u',1,0)");
  await run(
    "INSERT INTO push_subscriptions VALUES('sub','o','u','https://push.invalid/test','test','test',0,0)",
  );
  expect((await create()).status).toBe(201);
  expect(
    (await create({ ...assignment, startAt: "2036-12-03T10:00:00Z", endAt: "2036-12-03T12:00:00Z" })).status,
  ).toBe(201);
  const first = await api("a/schedule" + weekQuery + "&limit=1");
  const second = await api("a/schedule" + weekQuery + "&cursor=" + encodeURIComponent(first.meta.nextCursor));
  expect(second.data[0].id).not.toBe(first.data[0].id);
  expect(first.tag).toBe(second.tag);
  const token = (await check(first.tag)).data.validationToken;
  const key = crypto.randomUUID();
  await run(
    "CREATE TRIGGER reject_test_publish BEFORE INSERT ON audit_logs WHEN NEW.action='publishSchedule' BEGIN SELECT RAISE(ABORT,'rollback'); END",
  );
  expect((await publish(first.tag, token, key)).status).toBe(500);
  expect((await list()).tag).toBe(first.tag);
  expect(
    await scalar(
      "SELECT COUNT(*) FROM shifts WHERE draft_revision_id IS NOT NULL AND published_revision_id IS NULL",
    ),
  ).toBe(2);
  for (const table of [
    "schedule_publications",
    "schedule_publication_items",
    "notification_outbox",
    "notifications",
  ])
    expect(await scalar("SELECT COUNT(*) FROM " + table)).toBe(0);
  await run("DROP TRIGGER reject_test_publish");
  expect((await publish(first.tag, token, key)).status).toBe(201);
  expect(await scalar("SELECT COUNT(*) FROM notification_outbox WHERE status='PENDING'")).toBe(1);
  expect(await scalar("SELECT COUNT(*) FROM schedule_publication_items")).toBe(2);
});
it("requires a fresh range check, including unchanged assignments and excluding unpublished days outside the selection", async () => {
  const { api, create, list, check, publish } = await scheduleFixture();
  const a = await create();
  const b = await create({ ...assignment, startAt: "2036-12-03T10:00:00Z", endAt: "2036-12-03T12:00:00Z" });
  const sub = { ...period, dateTo: period.dateFrom };
  const tag = (await api("a/schedule?" + new URLSearchParams(sub))).tag;
  const proof = (await check(tag, sub)).data.validationToken;
  expect((await publish((await list()).tag, proof)).status).toBe(409);
  const p = await api(
    "a/schedule/publications",
    { ...sub, validationToken: proof },
    tag,
    crypto.randomUUID(),
  );
  expect(p.data.changedShiftIds).toEqual([a.data.id]);
  expect((await api("a/shifts/" + b.data.id)).data.published).toBeNull();
  await run(
    "UPDATE availability_overrides SET availability_type='UNAVAILABLE' WHERE local_date='2036-12-02'",
  );
  expect((await check()).error.code).toBe("AVAILABILITY_CONFLICT");
});

it("commits just one competing publication and reauthorizes before replay", async () => {
  const { create, list, check, publish } = await scheduleFixture();
  await create();
  const { tag } = await list();
  const token = (await check(tag)).data.validationToken;
  const keys = [crypto.randomUUID(), crypto.randomUUID()];
  const results = await Promise.all(keys.map((key) => publish(tag, token, key)));
  const winner = results.findIndex((r) => r.status === 201);
  expect(winner).toBeGreaterThanOrEqual(0);
  expect([409, 412]).toContain(results[1 - winner].status);
  expect(await scalar("SELECT COUNT(*) FROM schedule_publications")).toBe(1);
  expect(await scalar("SELECT COUNT(*) FROM schedule_publication_items")).toBe(1);
  expect(await scalar("SELECT COUNT(*) FROM notifications")).toBe(1);
  await run("DELETE FROM admin_store_assignments WHERE store_id='a'");
  expect((await publish(tag, token, keys[winner])).status).toBe(404);
});

async function templateFixture() {
  const ctx = await scheduleFixture();
  await run("INSERT INTO template_permissions VALUES ('o','t','schedule.template.manage')");
  const items = [1, 3].map((dayOfWeek) => ({ employeeId: "e", dayOfWeek, startMinute: 1320, endMinute: 60 }));
  const pattern = { name: "Dinner", items };
  const created = await ctx.api("a/schedule-templates", pattern, null, crypto.randomUUID());
  expect(created.status).toBe(201);
  const path = "a/schedule-templates/" + created.data.id;
  const apply = (tag, key = crypto.randomUUID(), weekStart = period.dateFrom) =>
    ctx.api(path + "/apply", { weekStart }, tag, key);
  return { ...ctx, pattern, path, apply };
}

it("copies shift times, permits adjustments and rejects new assignments using disabled templates", async () => {
  const { api, create } = await scheduleFixture();
  const input = { name: "Night", startMinute: 1320, endMinute: 60, color: null, status: "ACTIVE" };
  const key = crypto.randomUUID();
  const save = (value) => api("a/shift-templates", value, null, key);
  expect((await save(input)).status).toBe(403);
  await run("INSERT INTO template_permissions VALUES ('o','t','schedule.template.manage')");
  expect((await save({ ...input, endMinute: 1320 })).status).toBe(422);
  const saved = await save(input);
  expect(saved.status).toBe(201);
  expect(await save(input)).toEqual(saved);
  const id = saved.data.id;
  const shift = await create({ ...assignment, shiftTemplateId: id });
  expect(shift.status).toBe(201);
  const path = "a/shift-templates/" + id;
  const { tag } = await api(path);
  expect(
    (await api(path, { ...input, status: "INACTIVE", startMinute: 1200 }, tag, null, "PUT")).status,
  ).toBe(200);
  expect((await api(path, input, tag, null, "PUT")).status).toBe(412);
  expect((await api("a/shifts/" + shift.data.id)).data.draft).toEqual(shift.data.draft);
  expect((await create({ ...assignment, shiftTemplateId: id })).status).toBe(404);
  expect((await api("b/shift-templates")).status).toBe(404);
});
it("applies an overnight pattern once as private drafts and refuses overwrite", async () => {
  const { api, path, apply, list, pattern } = await templateFixture();
  const before = await list();
  expect((await apply(before.tag, crypto.randomUUID(), "2036-12-02")).status).toBe(422);
  const old = await api(path);
  expect(old.data.items).toEqual(pattern.items);
  expect((await api(path, { ...pattern, name: "Late" }, old.tag, null, "PUT")).status).toBe(200);
  expect((await apply(before.tag)).status).toBe(412);
  const { tag } = await list(),
    key = crypto.randomUUID();
  const saved = await apply(tag, key);
  expect(saved.status).toBe(200);
  expect(await apply(tag, key)).toEqual(saved);
  expect(saved.data.createdShiftIds).toHaveLength(2);
  expect((await list()).data.map((s) => s.draft.endAt)).toEqual([
    "2036-12-02T00:00:00.000Z",
    "2036-12-04T00:00:00.000Z",
  ]);
  expect((await api("me/schedule" + weekQuery)).data).toEqual([]);
  expect((await apply(saved.tag)).error.code).toBe("SHIFT_OVERLAP");
  expect(await scalar("SELECT count(*) FROM shifts")).toBe(2);
  await run("DELETE FROM template_permissions WHERE permission_key='schedule.write'");
  expect((await apply(tag, key)).status).toBe(403);
});
it("rejects one unavailable day, revoked membership and late batch failures without partial writes", async () => {
  const { list, apply } = await templateFixture();
  const { tag } = await list();
  await run(
    "UPDATE availability_overrides SET availability_type='UNAVAILABLE' WHERE local_date='2036-12-04'",
  );
  expect((await apply(tag)).error.code).toBe("AVAILABILITY_CONFLICT");
  await run("UPDATE availability_overrides SET availability_type='AVAILABLE'");
  await run("UPDATE employee_store_assignments SET status='INACTIVE' WHERE store_id='a'");
  expect((await apply(tag)).error.code).toBe("MEMBERSHIP_CONFLICT");
  await run("UPDATE employee_store_assignments SET status='ACTIVE'");
  await run(
    "CREATE TRIGGER stop_apply BEFORE INSERT ON audit_logs WHEN NEW.action='applyScheduleTemplate' BEGIN SELECT RAISE(ABORT,'rollback'); END",
  );
  expect((await apply(tag)).status).toBe(500);
  expect((await list()).tag).toBe(tag);
  for (const table of ["shifts", "shift_revisions"])
    expect(await scalar("SELECT count(*) FROM " + table)).toBe(0);
});

it("rejects ambiguous and missing Sunday wall times and overlapping items inside the same pattern", async () => {
  const { api, path, apply, list, pattern } = await templateFixture();
  const replace = async (items) =>
    expect((await api(path, { name: pattern.name, items }, (await api(path)).tag, null, "PUT")).status).toBe(
      200,
    );
  await replace([{ employeeId: "e", dayOfWeek: 7, startMinute: 150, endMinute: 210 }]);
  for (const weekStart of ["2036-03-24", "2036-10-20"]) {
    const dateTo = new Date(Date.parse(weekStart) + 6 * 86400000).toISOString().slice(0, 10);
    const { tag } = await api("a/schedule?" + new URLSearchParams({ dateFrom: weekStart, dateTo }));
    expect((await apply(tag, crypto.randomUUID(), weekStart)).error.code).toBe("INVALID_LOCAL_TIME");
  }
  await replace([pattern.items[0], pattern.items[0]]);
  expect((await apply((await list()).tag)).error.code).toBe("SHIFT_OVERLAP");
  expect(await scalar("SELECT COUNT(*) FROM shifts")).toBe(0);
});
