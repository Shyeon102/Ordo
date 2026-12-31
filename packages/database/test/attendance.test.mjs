import { beforeEach, it, expect } from "vitest";
import { hashPassword } from "better-auth/crypto";
import { createIdentityApi } from "../../../apps/api/dist/identity.js";
import { matches } from "../../../apps/api/dist/punch.js";
import { db, migrate, run, scalar } from "./db";
import { seed } from "../src/seed";
import { publishDrafts } from "../src/revisions";
import { detectMissing } from "../../../apps/api/dist/attendance-detection.js";

const origin = "https://ordo.invalid",
  east = "/stores/east",
  clock = "/me/attendance/",
  mine = "/me/correction-requests",
  queue = east + "/correction-requests",
  input = { storeId: "east" };
let app, ip, staff, owner;
async function api(cookie, path, body, tag, key = crypto.randomUUID()) {
  const res = await app.request(origin + "/api" + (path.startsWith("/auth") ? "" : "/v1") + path, {
    method: body ? "POST" : "GET",
    headers: {
      origin,
      cookie,
      "content-type": "application/json",
      "cf-connecting-ip": "192.0.2.3",
      "idempotency-key": key,
      ...(tag ? { "if-match": tag } : {}),
    },
    body: JSON.stringify(body),
  });
  return {
    status: res.status,
    tag: res.headers.get("etag"),
    cookie: res.headers
      .getSetCookie()
      .map((s) => s.split(";")[0])
      .join("; "),
    ...(await res.json()),
  };
}
beforeEach(async () => {
  await migrate();
  await seed(db);
  ip = "192.0.2.3";
  app = createIdentityApi({ db, origin, secret: crypto.randomUUID(), clientIp: () => ip });
  async function login(id) {
    const password = crypto.randomUUID();
    await run(
      "INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,'credential',?,?,0,0)",
      id,
      "auth-" + id,
      "auth-" + id,
      await hashPassword(password),
    );
    const r = await api("", "/auth/sign-in/username", { username: id.replace("-", "_"), password });
    expect(r.status).toBe(200);
    return r.cookie;
  }
  staff = await login("worker-a");
  owner = await login("owner");
});
it("trusts only server-supplied IP, rejects ambiguous networks, inactive assignment and admin-only punches", async () => {
  expect(matches("2001:db8::f", "2001:db8::/64")).toBe(true);
  expect(matches("2001:db9::1", "2001:db8::/32")).toBe(false);
  expect(matches("192.0.2.2", "192.0.2.0/30")).toBe(true);
  expect(matches("192.0.2.4", "192.0.2.0/30")).toBe(false);
  expect((await api(owner, clock + "status")).status).toBe(403);
  expect((await api(staff, east + "/attendance-exceptions")).status).toBe(403);
  expect((await api(staff, clock + "network?storeId=east")).data.allowed).toBe(true);
  ip = undefined;
  expect((await api(staff, clock + "clock-in", input)).error.code).toBe("NETWORK_NOT_ALLOWED");
  ip = "192.0.2.3";
  await run("UPDATE store_networks SET ip_range='192.0.2.0/24' WHERE store_id='north'");
  expect((await api(staff, clock + "clock-in", input)).error.code).toBe("NETWORK_AMBIGUOUS");
  await run("UPDATE employee_store_assignments SET status='INACTIVE' WHERE store_id='east'");
  expect((await api(staff, clock + "clock-in", input)).status).toBe(404);
});
it("prevents duplicates, requires explicit missing OUT and preserves raw events after correction", async () => {
  const key = crypto.randomUUID();
  const first = await api(staff, clock + "clock-in", input, null, key);
  expect(first.status).toBe(201);
  expect((await api(staff, clock + "clock-in", input, null, key)).data).toEqual(first.data);
  expect((await api(staff, clock + "clock-in", input)).error.code).toBe("OPEN_SESSION_EXISTS");
  expect(
    await scalar("SELECT count(*) FROM notifications WHERE type='UNSCHEDULED_IN' AND user_id='worker-a'"),
  ).toBe(0);
  expect(
    await scalar("SELECT count(*) FROM notifications WHERE type='UNSCHEDULED_IN' AND user_id='owner'"),
  ).toBe(1);
  const { id, startedAt } = first.data.session;
  const next = await api(staff, clock + "clock-in", {
    ...input,
    previousSession: { id, revision: 1, confirmMissingOut: true },
  });
  expect(next.data.previousIncompleteSessionId).toBe(id);
  const out = { ...input, sessionId: next.data.session.id, expectedRevision: 1 };
  expect((await api(staff, clock + "clock-out", { ...out, expectedRevision: 0 })).error.code).toBe(
    "SESSION_CHANGED",
  );
  expect((await api(staff, clock + "clock-out", out)).data.session.status).toBe("COMPLETED");
  expect((await api(staff, clock + "clock-out", out)).error.code).toBe("NO_OPEN_SESSION");
  const ex = (await api(staff, "/me/attendance-exceptions")).data[0];
  expect(ex.workSessionId).toBe(id);
  const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(
    new Date(startedAt),
  );
  const req = await api(staff, mine, {
    ...input,
    localDate,
    workSessionId: id,
    exceptionId: ex.id,
    requestedEndAt: next.data.session.startedAt,
    reason: "Missed OUT",
  });
  expect(req.status).toBe(201);
  const path = queue + "/" + req.data.id;
  const ctx = await api(owner, path);
  expect(ctx.data.rawEvents).toHaveLength(1);
  const body = { decision: "APPROVED", reason: "Checked" };
  expect((await api(owner, path + "/review", body)).status).toBe(428);
  const result = await api(owner, path + "/review", body, ctx.tag);
  expect(result.data.status).toBe("APPROVED");
  const detail = await api(owner, east + "/work-sessions/" + id);
  expect(detail.data.rawEvents).toEqual(ctx.data.rawEvents);
  expect(detail.data.endedAt).toBe(next.data.session.startedAt);
  expect(detail.data.clockOutEventId).toBeNull();
  expect((await api(owner, east + "/attendance-exceptions/" + ex.id)).data.status).toBe("RESOLVED");
  expect(await scalar("SELECT count(*) FROM attendance_corrections WHERE work_session_id=?", id)).toBe(1);
});
it("rolls back all writes on audit failure and blocks locked periods", async () => {
  await run("CREATE TRIGGER test_stop BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT,'test'); END");
  expect((await api(staff, clock + "clock-in", input)).status).toBe(500);
  expect((await api(staff, clock + "status")).data.openSession).toBeNull();
  expect(await scalar("SELECT count(*) FROM attendance_events WHERE store_id='east'")).toBe(0);
  expect(await scalar("SELECT count(*) FROM notifications WHERE type='UNSCHEDULED_IN'")).toBe(0);
  expect(
    (
      await api(staff, mine, {
        storeId: "north",
        localDate: "2026-11-02",
        workSessionId: "done",
        requestedEndAt: "2026-11-02T11:00:00Z",
        reason: "Test",
      })
    ).error.code,
  ).toBe("PERIOD_LOCKED");
});
async function publish(start, end) {
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(start));
  await db.batch([
    db
      .prepare("INSERT INTO shifts VALUES('slot','demo','east',?,NULL,NULL,'owner',?,?)")
      .bind(day, start, start),
    db
      .prepare(
        "INSERT INTO shift_revisions VALUES('rev','demo','slot','worker-a',NULL,'ASSIGNED',?,?,NULL,'owner',?)",
      )
      .bind(start, end, start),
    db.prepare("UPDATE shifts SET draft_revision_id='rev' WHERE id='slot'"),
    db
      .prepare("INSERT INTO schedule_publications VALUES('pub','demo','east',?,?,'owner',?,NULL)")
      .bind(day, day, start),
    ...publishDrafts(db, "demo", "pub", [{ shiftId: "slot", revisionId: "rev" }], start),
  ]);
  return day;
}
it("links only published shifts and rejects mismatched stores, replay after losing network and concurrent clock-ins", async () => {
  const now = Date.now();
  await publish(now - 5000, now + 60000);
  const key = crypto.randomUUID();
  const results = await Promise.all([
    api(staff, clock + "clock-in", input, null, key),
    api(staff, clock + "clock-in", input),
  ]);
  expect(results.filter((r) => r.status === 201)).toHaveLength(1);
  const { session } = results.find((r) => r.status === 201).data;
  expect(session.shiftRevisionId).toBe("rev");
  expect(await scalar("SELECT count(*) FROM notifications WHERE type='UNSCHEDULED_IN'")).toBe(0);
  ip = "192.0.2.2";
  expect((await api(staff, clock + "clock-in", input, null, key)).error.code).toBe("NETWORK_NOT_ALLOWED");
  expect(
    (await api(staff, clock + "clock-out", { storeId: "south", expectedRevision: 1, sessionId: session.id }))
      .error.code,
  ).toBe("SESSION_STORE_MISMATCH");
  expect(await scalar("SELECT count(*) FROM attendance_events WHERE store_id='east'")).toBe(1);
});
it("checks explicit grace once, never auto-credits absences, validates resolution tag and records both notices", async () => {
  const actor = { organizationId: "demo", userId: "owner" };
  const now = Date.now();
  await publish(now - 3600000, now - 60000);
  await expect(detectMissing(db, actor, "east", "rev")).rejects.toThrow("POLICY_UNRESOLVED");
  expect(await detectMissing(db, actor, "east", "rev", 120000)).toBeNull();
  const id = await detectMissing(db, actor, "east", "rev", 1000);
  expect(id).toBeTruthy();
  expect(await detectMissing(db, actor, "east", "rev", 1000)).toBeNull();
  expect(await scalar("SELECT count(*) FROM notifications WHERE type='MISSING_BOTH'")).toBe(2);
  const path = east + "/attendance-exceptions/" + id;
  const ex = await api(owner, path);
  expect(ex.data.exceptionType).toBe("MISSING_BOTH");
  const result = await api(owner, path + "/resolve", { resolution: "ABSENT", reason: "Checked" }, ex.tag);
  expect(result.data.resolution).toBe("ABSENT");
  expect(await scalar("SELECT count(*) FROM work_sessions WHERE store_id='east'")).toBe(0);
});
it("allows cancellation, rejects stale reviews and creates no synthetic events on manual entry", async () => {
  const start = "2026-12-01T22:00:00.000Z",
    end = "2026-12-02T03:00:00.000Z";
  const body = {
    storeId: "east",
    localDate: "2026-12-01",
    requestedStartAt: start,
    requestedEndAt: end,
    reason: "offline",
  };
  const first = await api(staff, mine, body);
  const own = mine + "/" + first.data.id,
    path = queue + "/" + first.data.id;
  const stale = await api(owner, path);
  expect((await api(staff, own + "/cancel", {}, (await api(staff, own)).tag)).data.status).toBe("CANCELLED");
  expect((await api(owner, path + "/review", { decision: "APPROVED", reason: "OK" }, stale.tag)).status).toBe(
    412,
  );
  const second = await api(staff, mine, body),
    detail = queue + "/" + second.data.id;
  const approved = await api(
    owner,
    detail + "/review",
    {
      decision: "APPROVED_WITH_CHANGES",
      startAt: start,
      endAt: "2026-12-02T04:00:00.000Z",
      reason: "Reviewed",
    },
    (await api(owner, detail)).tag,
  );
  expect(approved.data.status).toBe("APPROVED_WITH_CHANGES");
  const id = approved.data.workSessionId;
  const session = await api(owner, east + "/work-sessions/" + id);
  expect(session.data.rawEvents).toEqual([]);
  const direct = await api(
    owner,
    east + "/attendance-corrections",
    {
      employeeId: "worker-a",
      localDate: body.localDate,
      workSessionId: id,
      startAt: start,
      endAt: end,
      reason: "manual",
    },
    session.tag,
  );
  expect(direct.data.revision).toBe(2);
  expect(await scalar("SELECT count(*) FROM attendance_corrections WHERE work_session_id=?", id)).toBe(2);
});
it("links both Paris calendar months, prevents self review and rejects a different employee's session", async () => {
  const body = {
    storeId: "east",
    localDate: "2026-11-30",
    requestedStartAt: "2026-11-30T21:00:00.000Z",
    requestedEndAt: "2026-12-01T04:30:00.000Z",
    reason: "offline",
  };
  expect(
    (await api(staff, mine, { ...body, storeId: "north", workSessionId: "live", localDate: "2026-12-02" }))
      .status,
  ).toBe(404);
  const r = await api(staff, mine, body);
  const path = queue + "/" + r.data.id;
  await run("UPDATE users SET is_super_admin=1 WHERE id='worker-a'");
  const ctx = await api(staff, path);
  expect((await api(staff, path + "/review", { decision: "APPROVED", reason: "test" }, ctx.tag)).status).toBe(
    403,
  );
  const approved = await api(
    owner,
    path + "/review",
    { decision: "APPROVED", reason: "OK" },
    (await api(owner, path)).tag,
  );
  expect(
    await scalar(
      "SELECT count(*) FROM work_session_periods WHERE work_session_id=?",
      approved.data.workSessionId,
    ),
  ).toBe(2);
  expect((await api(staff, "/me/work-sessions?dateFrom=2026-11-30&dateTo=2026-11-30")).data).toHaveLength(1);
  expect(
    (await api(owner, east + "/work-sessions?dateFrom=2026-11-30&dateTo=2026-11-30&status=OPEN")).data,
  ).toHaveLength(0);
});
it("rejects corrections without mutating sessions and preserves the original review on replay", async () => {
  const r = await api(staff, mine, {
    storeId: "east",
    localDate: "2026-12-01",
    requestedStartAt: "2026-12-01T09:00:00Z",
    requestedEndAt: "2026-12-01T12:00:00Z",
    reason: "test",
  });
  const path = queue + "/" + r.data.id,
    key = crypto.randomUUID(),
    ctx = await api(owner, path);
  const review = (reason) => api(owner, path + "/review", { decision: "REJECTED", reason }, ctx.tag, key);
  expect((await review("checked")).data.status).toBe("REJECTED");
  expect((await review("checked")).data.reviewNote).toBe("checked");
  expect((await review("different")).error.code).toBe("IDEMPOTENCY_KEY_REUSED");
  expect(await scalar("SELECT count(*) FROM work_sessions WHERE store_id='east'")).toBe(0);
});
