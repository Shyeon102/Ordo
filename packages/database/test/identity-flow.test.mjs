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
  app = createIdentityApi({ db, origin, secret: crypto.randomUUID() + crypto.randomUUID() });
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
