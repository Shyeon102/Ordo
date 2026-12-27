import type { D1Database } from "@cloudflare/workers-types";
import { MeSchema, StoreSchema, type Me } from "@ordo/contracts/dto";
import { paginatedSchema, paginationQuerySchema } from "@ordo/contracts";
import { createAuthAdapter } from "@ordo/database";
import { betterAuth } from "better-auth";
import { admin, username } from "better-auth/plugins";
import { z } from "zod";
import { requireAccess, type Actor } from "./access.js";
import type { Context } from "hono";
import { ApiError, type ApiEnv } from "./errors.js";
import { createApi } from "./index.js";
import { validate } from "./validate.js";

export type IdentityConfig = { db: D1Database; origin: string; secret: string };

export async function identity(db: D1Database, { userId, organizationId }: Actor): Promise<Me> {
  const [accounts, grants, stores] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT u.display_name AS displayName,u.preferred_language AS preferredLanguage,
      u.is_super_admin AS owner,a.id AS adminId,a.all_stores AS allStores,
      e.id AS employeeId,n.push_enabled AS pushEnabled
      FROM users u JOIN organizations o ON o.id=u.organization_id AND o.status='ACTIVE'
      JOIN user b ON b.id=u.auth_user_id AND b.banned=0
      LEFT JOIN admin_profiles a ON a.user_id=u.id AND a.status='ACTIVE'
      LEFT JOIN employee_profiles e ON e.user_id=u.id AND e.employment_status='ACTIVE'
      LEFT JOIN notification_preferences n ON n.user_id=u.id
      WHERE u.id=? AND u.organization_id=? AND u.status='ACTIVE'`,
      )
      .bind(userId, organizationId),
    db
      .prepare(
        `WITH p AS (SELECT * FROM admin_profiles WHERE user_id=? AND status='ACTIVE')
      SELECT permission_key FROM p JOIN template_permissions ON template_id=p.permission_template_id
      UNION SELECT permission_key FROM p JOIN admin_permission_overrides ON admin_id=p.id WHERE effect='ALLOW'
      EXCEPT SELECT permission_key FROM p JOIN admin_permission_overrides ON admin_id=p.id WHERE effect='DENY'`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT s.id,m.admin_id,e.employee_id FROM stores s
      LEFT JOIN admin_store_assignments m ON m.store_id=s.id AND m.admin_id=(SELECT id FROM admin_profiles WHERE user_id=? AND status='ACTIVE')
      LEFT JOIN employee_store_assignments e ON e.store_id=s.id AND e.status='ACTIVE'
        AND e.employee_id=(SELECT id FROM employee_profiles WHERE user_id=? AND employment_status='ACTIVE')
      WHERE s.organization_id=? AND s.status='ACTIVE' AND (m.admin_id IS NOT NULL OR e.employee_id IS NOT NULL) ORDER BY s.id`,
      )
      .bind(userId, userId, organizationId),
  ]);
  const row = accounts.results[0];
  if (!row) throw new ApiError("AUTH_REQUIRED");
  const owner = row.owner === 1;
  return MeSchema.parse({
    userId,
    displayName: row.displayName,
    preferredLanguage: row.preferredLanguage,
    employeeId: row.employeeId,
    adminId: row.adminId,
    isSuperAdmin: owner,
    permissions: owner
      ? MeSchema.shape.permissions.element.options
      : grants.results.map((r) => r.permission_key),
    adminStoreScope: {
      allStores: owner || row.allStores === 1,
      storeIds: stores.results.filter((r) => r.admin_id).map((r) => r.id),
    },
    employeeStoreIds: stores.results.filter((r) => r.employee_id).map((r) => r.id),
    pushEnabled: row.pushEnabled === 1,
    serverTime: new Date().toISOString(),
  });
}

export function createIdentityApi({ db, origin, secret }: IdentityConfig) {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) ||
    secret.length < 32
  )
    throw new Error("Invalid auth configuration");
  const auth = betterAuth({
    baseURL: origin,
    secret,
    database: createAuthAdapter(db),
    logger: { disabled: true },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12, maxPasswordLength: 128 },
    session: { cookieCache: { enabled: false }, expiresIn: 604800 },
    advanced: {
      cookiePrefix: "ordo",
      useSecureCookies: true,
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    plugins: [username(), admin({ defaultRole: "employee", impersonation: { enabled: false } })],
    rateLimit: { enabled: true, storage: "database" },
  });
  const access = requireAccess({
    getSession: (input) => auth.api.getSession(input),
    async findAccount(id) {
      const row = await db
        .prepare(
          `SELECT b.id AS authUserId,b.banned,u.id AS userId,u.organization_id AS organizationId,
        u.status AS userStatus,o.status AS organizationStatus FROM user b JOIN users u ON u.auth_user_id=b.id
        JOIN organizations o ON o.id=u.organization_id WHERE b.id=?`,
        )
        .bind(id)
        .first();
      return row && { ...row, banned: row.banned !== 0 };
    },
    // Self routes only. Resource writes must recheck their target after the version read.
    authorize: async () => ({ inScope: true, permitted: true }),
  });
  const app = createApi();
  app.use("/api/*", async (c, next) => {
    if (new URL(c.req.url).origin !== origin) throw new ApiError("ORIGIN_REJECTED");
    await next();
  });
  async function native(c: Context<ApiEnv>, path: string, body: object) {
    const headers = new Headers(c.req.raw.headers);
    headers.delete("content-length");
    headers.set("content-type", "application/json");
    const result = await auth.handler(
      new Request(origin + "/api/auth/" + path, { method: "POST", headers, body: JSON.stringify(body) }),
    );
    if (!result.ok)
      throw new ApiError(
        result.status === 429
          ? "RATE_LIMITED"
          : result.status >= 500
            ? "TEMPORARILY_UNAVAILABLE"
            : "AUTH_REQUIRED",
      );
    // Only the HttpOnly cookie leaves the auth boundary, never the native token or user.

    for (const cookie of result.headers.getSetCookie()) c.header("Set-Cookie", cookie, { append: true });
    return c.json({ data: { ok: true } });
  }
  app.post(
    "/api/auth/sign-in/username",
    validate(
      "json",
      z.strictObject({ username: z.string().min(1).max(128), password: z.string().min(1).max(128) }),
    ),
    (c) => native(c, "sign-in/username", c.req.valid("json")),
  );
  app.post("/api/auth/sign-out", (c) => native(c, "sign-out", {}));
  app.get("/api/v1/me", access, async (c) => c.json({ data: await identity(db, c.var.actor) }));
  app.get("/api/v1/stores", access, validate("query", paginationQuerySchema), async (c) => {
    const actor = c.var.actor;
    const me = await identity(db, actor);
    const { cursor = "", limit = 50 } = c.req.valid("query");
    const read = me.permissions.includes("store.read");
    const ids = [...me.employeeStoreIds, ...(read ? me.adminStoreScope.storeIds : [])];
    const rows = await db
      .prepare(
        `SELECT id,name,legal_entity_name AS legalEntityName,address,status
      FROM stores WHERE organization_id=? AND status='ACTIVE' AND id>? AND
      (?=1 OR id IN (SELECT value FROM json_each(?))) ORDER BY id LIMIT ?`,
      )
      .bind(
        actor.organizationId,
        cursor,
        Number(read && me.adminStoreScope.allStores),
        JSON.stringify(ids),
        limit + 1,
      )
      .all();
    const data = rows.results.slice(0, limit);
    return c.json(
      paginatedSchema(StoreSchema).parse({
        data,
        meta: { nextCursor: rows.results.length > limit ? data.at(-1)?.id : null },
      }),
    );
  });
  return app;
}
