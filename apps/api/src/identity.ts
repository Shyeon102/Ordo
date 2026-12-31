import { registerAttendance } from "./attendance.js";
import { registerTemplates } from "./templates.js";
import { registerSchedule } from "./schedule.js";
import { registerAvailability } from "./availability.js";
import { identity } from "./profile.js";
import { listEmployees, createEmployee, issueInvitation, redeemInvitation } from "./workforce.js";
import type { D1Database } from "@cloudflare/workers-types";
import { StoreSchema, EmployeeCreateSchema, RedeemInviteSchema } from "@ordo/contracts/dto";
import { idSchema, paginatedSchema, paginationQuerySchema } from "@ordo/contracts";
import { createAuthAdapter } from "@ordo/database";
import { betterAuth } from "better-auth";
import { admin, username } from "better-auth/plugins";
import { z } from "zod";
import { requireAccess } from "./access.js";
import type { Context } from "hono";
import { ApiError, type ApiEnv } from "./errors.js";
import { createApi } from "./index.js";
import { validate } from "./validate.js";

export type IdentityConfig = {
  db: D1Database;
  origin: string;
  secret: string;
  invitationTtlMs?: number;
  clientIp?: (request: Request) => string | undefined;
};

export function createIdentityApi(config: IdentityConfig) {
  const { db, origin, secret } = config;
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
  app.get(
    "/api/v1/employees",
    access,
    validate(
      "query",
      paginationQuerySchema.extend({
        storeId: z.string().min(1).max(128).optional(),
        status: z.string().optional(),
      }),
    ),
    async (c) => c.json(await listEmployees(db, c.var.actor, c.req.valid("query"))),
  );
  app.post("/api/v1/employees", access, validate("json", EmployeeCreateSchema), async (c) => {
    const result = await createEmployee(db, c.var.actor, c.req.valid("json"), c.req.raw.headers);
    return c.json(result.body, result.status);
  });
  app.post(
    "/api/v1/users/:userId/invitations",
    access,
    validate("param", z.strictObject({ userId: idSchema })),
    async (c) => {
      if (!/^\s*(?:\{\s*\})?\s*$/.test(await c.req.text())) throw new ApiError("BAD_REQUEST");
      return c.json({ data: await issueInvitation(config, c.var.actor, c.req.valid("param").userId) }, 201);
    },
  );
  app.post("/api/v1/invitations/redeem", validate("json", RedeemInviteSchema), async (c) => {
    await redeemInvitation(db, c.req.valid("json"), c.req.header("cf-connecting-ip") ?? "local");
    return c.json({ data: { ok: true } });
  });
  registerAvailability(app, access, db);
  registerSchedule(app, access, db, secret);
  registerAttendance(app, access, config);
  registerTemplates(app, access, db);
  return app;
}
