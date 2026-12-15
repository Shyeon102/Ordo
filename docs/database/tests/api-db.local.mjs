// Copy into the temporary DB-01 package as test/api-db.test.mjs.
// Only the local workerd test pool supplies these bindings.
import { expect, it } from "vitest";
import { betterAuth } from "better-auth";
import { username, admin } from "better-auth/plugins";
import { db, migrate, scalar, stmt } from "./db";
import { activateInvitation, createAuthAdapter, guardedWrite as batch, readVersion, requireChange } from "../dist/index.js";
import { createApi } from "../../../apps/api/dist/index.js";
import { requireAccess } from "../../../apps/api/dist/access.js";
import { guardedWrite, resourceETag } from "../../../apps/api/dist/write-guards.js";
import { ApiError } from "../../../apps/api/dist/errors.js";
import { ProfileInputSchema, RedeemInviteSchema } from "../../contracts/dist/dto.js";

const origin = "https://ordo.invalid";
const path = "/api/v1/test-only";
const version = () => readVersion(db, "o");

async function provision() {
  await migrate();
  const input = RedeemInviteSchema.parse({
    username: "demo_user", password: crypto.randomUUID(), token: crypto.randomUUID(),
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input.token));
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  await db.batch([
    stmt("INSERT INTO organizations VALUES('o','Demo','ACTIVE',0,0)"),
    stmt("INSERT INTO user(id,name,username,email,createdAt,updatedAt) VALUES('issuer','Owner','owner','owner@ordo.invalid',0,0)"),
    stmt("INSERT INTO users(id,organization_id,auth_user_id,display_name,status,created_at,updated_at) VALUES('owner','o','issuer','Owner','ACTIVE',0,0)"),
    stmt("INSERT INTO invitation(id,invitedById,tokenHash,createdAt,expiresAt) VALUES('i','issuer',?,0,?)", hash, Date.now() + 60000),
    stmt("INSERT INTO users(id,organization_id,invitation_id,display_name,created_at,updated_at) VALUES('u','o','i','Demo',0,0)"),
    stmt("INSERT INTO employee_profiles(id,organization_id,user_id,color,created_at,updated_at) VALUES('e','o','u','#abcdef',0,0)"),
  ]);
  await activateInvitation(db, await version(), { ...input, userId: "u" });
  const auth = betterAuth({
    baseURL: origin, secret: crypto.randomUUID() + crypto.randomUUID(),
    database: createAuthAdapter(db),
    session: { cookieCache: { enabled: false } },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    plugins: [username(), admin({ defaultRole: "employee" })],
  });
  const signed = await auth.api.signInUsername({
    body: { username: input.username, password: input.password }, asResponse: true,
  });
  expect(signed.status).toBe(200);
  const cookie = signed.headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
  expect(Boolean(cookie)).toBe(true);
  return { auth, cookie };
}

async function findAccount(authUserId) {
  const row = await stmt(`SELECT a.id AS authUserId, a.banned, u.id AS userId,
    u.organization_id AS organizationId, u.status AS userStatus, o.status AS organizationStatus
    FROM user a JOIN users u ON u.auth_user_id=a.id JOIN organizations o ON u.organization_id=o.id
    WHERE a.id=?`, authUserId).first();
  return row && { ...row, banned: row.banned !== 0 };
}

// Exercise the two write guards together without registering a product route.
function probe(auth) {
  const access = requireAccess({
    getSession: input => auth.api.getSession(input),
    findAccount,
    authorize: async actor => ({ inScope: actor.organizationId === "o", permitted: actor.userId === "u" }),
  });
  return createApi().post(path, access, async c => {
    const actor = c.var.actor;
    const scope = { ...actor, resource: "probe", selector: null };
    const input = ProfileInputSchema.parse(await c.req.json());
    const result = await guardedWrite({
      scope, input, mode: "both", operationId: "probe", targetPath: path, headers: c.req.raw.headers,
    }, {
      async authorizeAndReadVersion() {
        const snapshot = await version();
        const active = await stmt(`SELECT 1 FROM users u JOIN organizations o ON u.organization_id=o.id
          JOIN user a ON u.auth_user_id=a.id WHERE u.id=? AND o.id=? AND u.status='ACTIVE'
          AND o.status='ACTIVE' AND a.banned=0`, actor.userId, actor.organizationId).first();
        if (!active) throw new ApiError("FORBIDDEN");
        return snapshot.version;
      },
      async lookup(key) {
        const row = await stmt(`SELECT request_hash, response_json FROM idempotency_keys
          WHERE organization_id=? AND user_id=? AND operation=? AND request_key=? AND expires_at>?`,
          key.organizationId, key.userId, key.operation, key.requestKey, Date.now()).first();
        return row && { requestHash: row.request_hash, result: JSON.parse(row.response_json) };
      },
      async commit(expected, receipt) {
        const response = { status: 200, body: { data: input } };
        const now = Date.now();
        await batch(db, { organizationId: actor.organizationId, version: expected }, [
          stmt("UPDATE users SET preferred_language=? WHERE id=? AND organization_id=? AND status='ACTIVE'",
            input.preferredLanguage, actor.userId, actor.organizationId),
          requireChange(db),
          stmt("INSERT INTO idempotency_keys VALUES(?,?,?,?,?,?,?,?)",
            receipt.organizationId, receipt.userId, receipt.operation, receipt.requestKey,
            receipt.requestHash, JSON.stringify(response), now, now + 60000),
        ]);
        return response;
      },
    });
    return c.json(result.body, result.status);
  });
}

it("connects activation, cookie access, conditional writes, replay and termination", async () => {
  const { auth, cookie } = await provision();
  const app = probe(auth);
  const before = await version();
  const tag = await resourceETag({ organizationId: "o", userId: "u", resource: "probe", selector: null }, before.version);
  const key = crypto.randomUUID();
  const send = (language, id = key, session = cookie) => app.request(origin + path, {
    method: "POST", body: JSON.stringify({ preferredLanguage: language }),
    headers: { origin, cookie: session, "content-type": "application/json", "if-match": tag, "idempotency-key": id },
  });
  expect((await send("fr", key, "")).status).toBe(401);
  const saved = await send("fr");
  expect(saved.status).toBe(200);
  expect(await saved.json()).toEqual({ data: { preferredLanguage: "fr" } });
  const retry = await send("fr");
  expect(retry.status).toBe(200);
  expect(await retry.json()).toEqual({ data: { preferredLanguage: "fr" } });
  expect((await send("en")).status).toBe(409);
  expect((await send("en", crypto.randomUUID())).status).toBe(412);
  expect((await version()).version).toBe(before.version + 1);
  expect(await scalar("SELECT COUNT(*) FROM idempotency_keys")).toBe(1);
  expect(await scalar("SELECT preferred_language FROM users WHERE id='u'")).toBe("fr");
  await batch(db, await version(), [
    stmt("UPDATE employee_profiles SET employment_status='TERMINATED' WHERE id='e'"), requireChange(db),
  ]);
  expect(await scalar("SELECT COUNT(*) FROM session")).toBe(0);
  expect((await send("fr")).status).toBe(401);
});
