import type { D1Database } from "@cloudflare/workers-types";
import {
  EmployeeSchema,
  LinkIssuedSchema,
  type EmployeeCreate,
  type Me,
  type RedeemInvite,
} from "@ordo/contracts/dto";
import { guardedWrite as batch, requireChange, readVersion, activateInvitation } from "@ordo/database";
import { v7 } from "uuid";
import { ApiError } from "./errors.js";
import { guardedWrite } from "./write-guards.js";
import type { Actor } from "./access.js";
import type { IdentityConfig } from "./identity.js";
import { identity } from "./profile.js";

const day = 86400000;
function audit(db: D1Database, actor: Actor, action: string, target: string, now: number) {
  return db
    .prepare(
      "INSERT INTO audit_logs(id,organization_id,actor_user_id,action,entity_type,entity_id,created_at) VALUES(?,?,?,?,'users',?,?)",
    )
    .bind(v7(), actor.organizationId, actor.userId, action, target, now);
}
function requirePermission(me: Me, key: "employee.create" | "employee.invite") {
  if (!me.permissions.includes(key)) throw new ApiError("FORBIDDEN");
}
async function checkStores(db: D1Database, actor: Actor, me: Me, ids: string[]) {
  const scope = me.adminStoreScope;
  if (!ids.length || (!scope.allStores && ids.some((id) => !scope.storeIds.includes(id))))
    throw new ApiError("RESOURCE_NOT_FOUND");
  const count = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM stores WHERE organization_id=? AND status='ACTIVE' AND id IN (SELECT value FROM json_each(?))",
    )
    .bind(actor.organizationId, JSON.stringify(ids))
    .first<number>("n");
  if (count !== ids.length) throw new ApiError("RESOURCE_NOT_FOUND");
}
const assertionFailed = (error: unknown) =>
  error instanceof Error && /CHECK constraint failed: ok=1/i.test(error.message);

export function createEmployee(db: D1Database, actor: Actor, input: EmployeeCreate, headers: Headers) {
  const { organizationId: org, userId: actorId } = actor;
  return guardedWrite(
    {
      scope: { ...actor, resource: "employees", selector: null },
      headers,
      mode: "idempotent",
      operationId: "createEmployee",
      targetPath: "/api/v1/employees",
      input,
    },
    {
      async authorizeAndReadVersion() {
        const expected = await readVersion(db, org);
        const me = await identity(db, actor);
        requirePermission(me, "employee.create");
        await checkStores(db, actor, me, input.storeIds);
        return expected.version;
      },
      async lookup(key) {
        const row = await db
          .prepare(
            "SELECT request_hash,response_json FROM idempotency_keys WHERE organization_id=? AND user_id=? AND operation=? AND request_key=?",
          )
          .bind(org, actorId, key.operation, key.requestKey)
          .first<{ request_hash: string; response_json: string }>();
        if (!row) return null;
        const data = EmployeeSchema.parse(JSON.parse(row.response_json).body.data);
        return { requestHash: row.request_hash, result: { status: 201, body: { data } } };
      },
      async commit(version, receipt) {
        if (!receipt) throw new ApiError("BAD_REQUEST");
        const now = Date.now(),
          userId = v7(),
          id = v7();
        const data = EmployeeSchema.parse({
          id,
          userId,
          displayName: input.displayName,
          username: null,
          employmentStatus: "ACTIVE",
          accountStatus: "INVITED",
          color: input.color ?? "#242424",
          storeIds: input.storeIds,
          hiredAt: input.hiredAt ?? null,
          terminatedAt: null,
        });
        const result = { status: 201 as const, body: { data } };
        const statements = [
          db
            .prepare(
              "INSERT INTO users(id,organization_id,display_name,created_at,updated_at) VALUES(?,?,?,?,?)",
            )
            .bind(userId, org, data.displayName, now, now),
          db
            .prepare(
              "INSERT INTO employee_profiles(id,organization_id,user_id,color,hired_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
            )
            .bind(id, org, userId, data.color, data.hiredAt, now, now),
          db
            .prepare(
              `INSERT INTO employee_store_assignments(organization_id,employee_id,store_id,assigned_by,assigned_at,updated_at)
          SELECT ?,?,value,?,?,? FROM json_each(?)`,
            )
            .bind(org, id, actorId, now, now, JSON.stringify(input.storeIds)),
        ];
        if (input.contract)
          statements.push(
            db
              .prepare(
                "INSERT INTO contract_hours(id,organization_id,employee_id,weekly_minutes,effective_from,created_by,created_at) VALUES(?,?,?,?,?,?,?)",
              )
              .bind(v7(), org, id, input.contract.weeklyMinutes, input.contract.effectiveFrom, actorId, now),
          );
        statements.push(
          audit(db, actor, "CREATE_EMPLOYEE", userId, now),
          db
            .prepare(
              `INSERT INTO idempotency_keys(organization_id,user_id,operation,request_key,request_hash,response_json,created_at,expires_at)
        VALUES(?,?,?,?,?,?,?,?)`,
            )
            .bind(
              org,
              actorId,
              receipt.operation,
              receipt.requestKey,
              receipt.requestHash,
              JSON.stringify(result),
              now,
              now + day,
            ),
        );
        try {
          await batch(db, { organizationId: org, version }, statements);
        } catch (error) {
          if (assertionFailed(error)) return "conflict";
          throw error;
        }
        return result;
      },
    },
  );
}

async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function issueInvitation(
  { db, origin, invitationTtlMs: ttl }: IdentityConfig,
  actor: Actor,
  userId: string,
) {
  const org = actor.organizationId;
  const expected = await readVersion(db, org);
  const me = await identity(db, actor);
  requirePermission(me, "employee.invite");
  const target = await db
    .prepare(
      `SELECT u.invitation_id,u.is_super_admin,a.id AS admin,e.id AS employee
   FROM users u LEFT JOIN employee_profiles e ON e.user_id=u.id AND e.employment_status='ACTIVE'
   LEFT JOIN admin_profiles a ON a.user_id=u.id AND a.status='ACTIVE'
   WHERE u.id=? AND u.organization_id=? AND u.status='INVITED' AND u.auth_user_id IS NULL`,
    )
    .bind(userId, org)
    .first();
  if (!target || (!target.employee && !target.admin && !target.is_super_admin))
    throw new ApiError("RESOURCE_NOT_FOUND");
  const privileged = !!target.admin || !!target.is_super_admin;
  if (privileged && !me.isSuperAdmin) throw new ApiError("RESOURCE_NOT_FOUND");
  if (!me.isSuperAdmin) {
    const assignments = await db
      .prepare(
        "SELECT store_id FROM employee_store_assignments WHERE employee_id=? AND organization_id=? AND status='ACTIVE'",
      )
      .bind(target.employee, org)
      .all<{ store_id: string }>();
    await checkStores(
      db,
      actor,
      me,
      assignments.results.map((r) => r.store_id),
    );
  }
  const now = Date.now();
  if (!ttl || ttl <= 0 || !Number.isSafeInteger(ttl) || !Number.isFinite(new Date(now + ttl).getTime()))
    throw new ApiError("POLICY_UNRESOLVED");
  const token = crypto.randomUUID() + crypto.randomUUID();
  const id = v7();
  const link = LinkIssuedSchema.parse({
    url: origin + "/invite#token=" + token,
    expiresAt: new Date(now + ttl).toISOString(),
  });
  try {
    await batch(db, expected, [
      db
        .prepare("UPDATE invitation SET expiresAt=min(expiresAt,?) WHERE id=? AND usedAt IS NULL")
        .bind(now, target.invitation_id),
      db
        .prepare(
          `INSERT INTO invitation(id,tokenHash,role,invitedById,createdAt,expiresAt)
      SELECT ?,?,?,auth_user_id,?,? FROM users WHERE id=? AND organization_id=? AND status='ACTIVE'`,
        )
        .bind(id, await digest(token), privileged ? "admin" : "employee", now, now + ttl, actor.userId, org),
      requireChange(db),
      db
        .prepare(
          "UPDATE users SET invitation_id=?,updated_at=? WHERE id=? AND organization_id=? AND status='INVITED' AND invitation_id IS ?",
        )
        .bind(id, now, userId, org, target.invitation_id),
      requireChange(db),
      audit(db, actor, "ISSUE_INVITATION", userId, now),
    ]);
  } catch (error) {
    if (assertionFailed(error)) throw new ApiError("CONCURRENT_WRITE");
    throw error;
  }
  return link;
}

export async function redeemInvitation(db: D1Database, input: RedeemInvite, ip: string) {
  const now = Date.now();
  // PoC redeem limit. Only a trusted edge supplies the address in a deployed Worker.
  const count = await db
    .prepare(
      `INSERT INTO rateLimit(id,key,count,lastRequest) VALUES(?,?,1,?)
   ON CONFLICT(key) DO UPDATE SET count=CASE WHEN lastRequest<=? THEN 1 ELSE count+1 END,
   lastRequest=CASE WHEN lastRequest<=? THEN excluded.lastRequest ELSE lastRequest END RETURNING count`,
    )
    .bind(crypto.randomUUID(), "redeem:" + (await digest(ip)), now, now - 60000, now - 60000)
    .first<number>("count");
  if (!count || count > 8) throw new ApiError("RATE_LIMITED");
  const target = await db
    .prepare(
      `SELECT u.id,u.organization_id FROM invitation i JOIN users u ON u.invitation_id=i.id
   WHERE tokenHash=? AND i.usedAt IS NULL AND i.expiresAt>? AND u.status='INVITED'`,
    )
    .bind(await digest(input.token), now)
    .first<{ id: string; organization_id: string }>();
  if (!target) throw new ApiError("TOKEN_INVALID");
  const expected = await readVersion(db, target.organization_id);
  try {
    await activateInvitation(db, expected, { ...input, userId: target.id });
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed: user.username/i.test(error.message))
      throw new ApiError("USERNAME_CONFLICT");
    if (assertionFailed(error)) {
      const valid = await db
        .prepare("SELECT 1 FROM invitation WHERE tokenHash=? AND usedAt IS NULL AND expiresAt>?")
        .bind(await digest(input.token), Date.now())
        .first();
      if (!valid || (await readVersion(db, target.organization_id)).version === expected.version)
        throw new ApiError("TOKEN_INVALID");
      throw new ApiError("CONCURRENT_WRITE");
    }
    throw error;
  }
}

// Current directory only. Historical access needs a separate archive permission and scope.
export async function listEmployees(
  db: D1Database,
  actor: Actor,
  query: { storeId?: string; status?: string; cursor?: string; limit?: number },
) {
  const me = await identity(db, actor);
  if (!me.permissions.includes("employee.read")) throw new ApiError("FORBIDDEN");
  const { storeId, status, cursor = "", limit = 50 } = query;
  if (storeId) await checkStores(db, actor, me, [storeId]);
  const scope = me.adminStoreScope;
  const rows = await db
    .prepare(
      `WITH visible AS (
    SELECT m.employee_id,m.store_id FROM employee_store_assignments m JOIN stores s ON s.id=m.store_id
    WHERE m.organization_id=? AND m.status='ACTIVE' AND s.status='ACTIVE'
      AND (?=1 OR m.store_id IN (SELECT value FROM json_each(?)))
    ORDER BY m.store_id
 )
 SELECT e.id,u.id AS userId,u.display_name AS displayName,b.username,e.employment_status AS employmentStatus,
 u.status AS accountStatus,e.color,e.hired_at AS hiredAt,e.terminated_at AS terminatedAt,
 json_group_array(v.store_id) AS stores
 FROM employee_profiles e JOIN users u ON e.user_id=u.id LEFT JOIN user b ON b.id=u.auth_user_id
 JOIN visible v ON v.employee_id=e.id WHERE e.organization_id=? AND e.id>? AND e.employment_status='ACTIVE'
 AND (? IS NULL OR e.employment_status=?)
 GROUP BY e.id HAVING (? IS NULL OR max(v.store_id=?)=1) ORDER BY e.id LIMIT ?`,
    )
    .bind(
      actor.organizationId,
      Number(scope.allStores),
      JSON.stringify(scope.storeIds),
      actor.organizationId,
      cursor,
      status ?? null,
      status ?? null,
      storeId ?? null,
      storeId ?? null,
      limit + 1,
    )
    .all();
  const data = rows.results
    .slice(0, limit)
    .map(({ stores, ...row }) => EmployeeSchema.parse({ ...row, storeIds: JSON.parse(String(stores)) }));
  return { data, meta: { nextCursor: rows.results.length > limit ? data.at(-1)!.id : null } };
}
