import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { z } from "zod";
import { v7 } from "uuid";
import { guardedWrite as batch, readVersion, requireChange } from "@ordo/database";
import {
  SessionSchema,
  AttendanceEventSchema,
  ExceptionSchema,
  CorrectionSchema,
  type Session,
  type Me,
} from "@ordo/contracts/dto";
import type { Actor } from "./access.js";
import { identity } from "./profile.js";
import { ApiError } from "./errors.js";
import { localDate } from "./schedule-validation.js";
import { guardedWrite, resourceETag, type Write } from "./write-guards.js";

export const iso = (v: number) => new Date(v).toISOString();
export const sessionCols =
  "id,employee_id employeeId,store_id storeId,shift_revision_id shiftRevisionId,started_at startedAt,ended_at endedAt,status,revision,clock_in_event_id clockInEventId,clock_out_event_id clockOutEventId";
export const exceptionCols =
  "id,employee_id employeeId,store_id storeId,work_session_id workSessionId,shift_revision_id shiftRevisionId,exception_type exceptionType,status,resolution,detected_at detectedAt";
export const correctionCols =
  "id,employee_id employeeId,store_id storeId,local_date localDate,exception_id exceptionId,work_session_id workSessionId,requested_start_at requestedStartAt,requested_end_at requestedEndAt,reason,status,review_note reviewNote,created_at createdAt";
type Value = string | number | null;
export function decode<T>(schema: z.ZodType<T>, row: Record<string, unknown>) {
  for (const [k, v] of Object.entries(row)) if (k.endsWith("At") && typeof v === "number") row[k] = iso(v);
  return schema.parse(row);
}
export function deny(): never {
  throw new ApiError("RESOURCE_NOT_FOUND");
}
export function invalid(): never {
  throw new ApiError("INVALID_INTERVAL");
}
export class Ledger {
  readonly writes: D1PreparedStatement[] = [];
  readonly now = Date.now();
  constructor(
    readonly db: D1Database,
    readonly actor: Actor,
    readonly me: Me,
    readonly version: number,
  ) {}
  static async open(db: D1Database, actor: Actor) {
    const { version } = await readVersion(db, actor.organizationId);
    return new Ledger(db, actor, await identity(db, actor), version);
  }
  get org() {
    return this.actor.organizationId;
  }
  get employee() {
    if (!this.me.employeeId) throw new ApiError("FORBIDDEN");
    return this.me.employeeId;
  }
  async admin(store: string, adjust = false) {
    if (!this.me.permissions.includes(adjust ? "attendance.adjust" : "attendance.read"))
      throw new ApiError("FORBIDDEN");
    if (
      !(this.me.adminStoreScope.allStores || this.me.adminStoreScope.storeIds.includes(store)) ||
      !(await this.sql(
        "SELECT 1 FROM stores WHERE id=? AND organization_id=? AND status='ACTIVE'",
        store,
        this.org,
      ).first())
    )
      deny();
  }
  sql(query: string, ...args: Value[]) {
    return this.db.prepare(query).bind(...args);
  }
  add(query: string, ...args: Value[]) {
    this.writes.push(this.sql(query, ...args));
  }
  change(query: string, ...args: Value[]) {
    this.add(query, ...args);
    this.writes.push(requireChange(this.db));
  }
  async list<T>(schema: z.ZodType<T>, query: string, ...args: Value[]) {
    return (await this.sql(query, ...args).all()).results.map((row) => decode(schema, row));
  }
  async session(id: string, store: string) {
    return (
      (
        await this.list(
          SessionSchema,
          `SELECT ${sessionCols} FROM work_sessions WHERE organization_id=? AND store_id=? AND id=?`,
          this.org,
          store,
          id,
        )
      )[0] ?? deny()
    );
  }
  async exception(id: string, store: string) {
    return (
      (
        await this.list(
          ExceptionSchema,
          `SELECT ${exceptionCols} FROM attendance_exceptions WHERE organization_id=? AND store_id=? AND id=?`,
          this.org,
          store,
          id,
        )
      )[0] ?? deny()
    );
  }
  async correction(id: string, store?: string) {
    return (
      (
        await this.list(
          CorrectionSchema,
          `SELECT ${correctionCols} FROM correction_requests WHERE organization_id=? AND id=? AND ${store ? "store_id" : "employee_id"}=?`,
          this.org,
          id,
          store ?? this.employee,
        )
      )[0] ?? deny()
    );
  }
  current() {
    return this.list(
      SessionSchema,
      `SELECT ${sessionCols} FROM work_sessions WHERE organization_id=? AND employee_id=? AND status='OPEN'`,
      this.org,
      this.employee,
    ).then((r) => r[0] ?? null);
  }
  events(s: Session) {
    return this.list(
      AttendanceEventSchema,
      "SELECT id,store_id storeId,event_type eventType,occurred_at occurredAt FROM attendance_events WHERE organization_id=? AND employee_id=? AND store_id=? AND id IN (?,?) ORDER BY occurred_at",
      this.org,
      s.employeeId,
      s.storeId,
      s.clockInEventId,
      s.clockOutEventId,
    );
  }
  async unlocked(store: string, from: string, to = from) {
    if (
      await this.sql(
        "SELECT 1 FROM monthly_closings WHERE organization_id=? AND store_id=? AND status!='OPEN' AND printf('%04d-%02d',year,month) BETWEEN ? AND ?",
        this.org,
        store,
        from.slice(0, 7),
        to.slice(0, 7),
      ).first()
    )
      throw new ApiError("PERIOD_LOCKED");
  }
  async periods(store: string, id: string, start: number, end = start) {
    const from = localDate(start),
      to = localDate(end);
    await this.unlocked(store, from, to);
    this.add("DELETE FROM work_session_periods WHERE organization_id=? AND work_session_id=?", this.org, id);
    this.add(
      `WITH RECURSIVE months(m) AS (SELECT ? UNION ALL SELECT date(m,'+1 month') FROM months WHERE m<?)
 INSERT INTO monthly_closings(id,organization_id,store_id,year,month,created_at,updated_at)
 SELECT lower(hex(randomblob(16))),?,?,strftime('%Y',m),strftime('%m',m),?,? FROM months WHERE NOT EXISTS(SELECT 1 FROM monthly_closings c WHERE c.store_id=? AND printf('%04d-%02d',c.year,c.month)=substr(m,1,7))`,
      from.slice(0, 7) + "-01",
      to.slice(0, 7) + "-01",
      this.org,
      store,
      this.now,
      this.now,
      store,
    );
    this.add(
      "INSERT INTO work_session_periods SELECT organization_id,?,id FROM monthly_closings WHERE organization_id=? AND store_id=? AND printf('%04d-%02d',year,month) BETWEEN ? AND ?",
      id,
      this.org,
      store,
      from.slice(0, 7),
      to.slice(0, 7),
    );
  }
  async notify(
    store: string,
    employee: string,
    type: string,
    id: string,
    who: "admin" | "employee" | "both",
  ) {
    const recipients = new Set<string>();
    const target = await this.sql(
      "SELECT user_id FROM employee_profiles WHERE organization_id=? AND id=?",
      this.org,
      employee,
    ).first<string>("user_id");
    if (!target) deny();
    if (who !== "admin") recipients.add(target);
    if (who !== "employee") {
      const admins = await this.sql(
        `SELECT u.id FROM users u JOIN user b ON b.id=u.auth_user_id AND b.banned=0 LEFT JOIN admin_profiles a ON a.user_id=u.id AND a.status='ACTIVE' WHERE u.organization_id=? AND u.status='ACTIVE' AND (u.is_super_admin=1 OR a.id IS NOT NULL)`,
        this.org,
      ).all<{ id: string }>();
      for (const { id: userId } of admins.results) {
        if (userId === target) continue;
        const m = await identity(this.db, { userId, organizationId: this.org });
        if (
          m.permissions.includes("attendance.read") &&
          (m.adminStoreScope.allStores || m.adminStoreScope.storeIds.includes(store))
        )
          recipients.add(userId);
      }
    }
    for (const user of recipients) {
      const n = v7();
      this.add(
        "INSERT INTO notifications(id,organization_id,user_id,type,payload,resource_type,resource_id,dedupe_key,created_at) VALUES(?,?,?,?,?,'attendance',?,?,?)",
        n,
        this.org,
        user,
        type,
        JSON.stringify({ storeId: store }),
        id,
        n,
        this.now,
      );
      this.add(
        `INSERT INTO notification_outbox(id,organization_id,notification_id,subscription_id,attempts,next_attempt_at,created_at,updated_at)
 SELECT lower(hex(randomblob(16))),s.organization_id,?,s.id,0,?,?,? FROM push_subscriptions s JOIN notification_preferences p ON p.user_id=s.user_id AND p.push_enabled=1 WHERE s.organization_id=? AND s.user_id=?`,
        n,
        this.now,
        this.now,
        this.now,
        this.org,
        user,
      );
    }
  }
  scope(resource: string, selector: Write["scope"]["selector"]) {
    return { ...this.actor, resource, selector };
  }
  tag(resource: string, selector: Write["scope"]["selector"]) {
    return resourceETag(this.scope(resource, selector), this.version);
  }
  async save(
    req: Request,
    operationId: string,
    store: string,
    input: Write["input"],
    resource: string,
    id: string,
    run: () => Promise<{ id: string; data: Write["input"] }>,
    create = false,
  ) {
    const scope = this.scope(resource, [store, id]);
    return guardedWrite(
      {
        scope,
        headers: req.headers,
        mode: create ? "idempotent" : "both",
        operationId,
        targetPath: new URL(req.url).pathname,
        input,
      },
      {
        authorizeAndReadVersion: async () => this.version,
        lookup: async (key) => {
          const row = await this.sql(
            "SELECT request_hash,response_json FROM idempotency_keys WHERE organization_id=? AND user_id=? AND operation=? AND request_key=?",
            this.org,
            this.actor.userId,
            key.operation,
            key.requestKey,
          ).first<{ request_hash: string; response_json: string }>();
          if (row && (await readVersion(this.db, this.org)).version !== this.version)
            throw new ApiError("CONCURRENT_WRITE");
          return row ? { requestHash: row.request_hash, result: JSON.parse(row.response_json) } : null;
        },
        commit: async (version, receipt) => {
          if (!receipt) throw new ApiError("BAD_REQUEST");
          const { id: entity, data } = await run();
          const result = {
            status: create ? (201 as const) : (200 as const),
            body: { data },
            etag: await resourceETag(scope, version + 1),
          };
          this.add(
            "INSERT INTO audit_logs(id,organization_id,actor_user_id,store_id,action,entity_type,entity_id,after_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
            v7(),
            this.org,
            this.actor.userId,
            store,
            operationId,
            resource,
            entity,
            JSON.stringify({
              id: entity,
              ...(["clockOut", "directCorrection"].includes(operationId) ||
              (operationId === "reviewCorrection" &&
                typeof input === "object" &&
                input &&
                !Array.isArray(input) &&
                input.decision !== "REJECTED")
                ? { calculation: "PENDING_POLICY" }
                : {}),
            }),
            this.now,
          );
          this.add(
            "INSERT INTO idempotency_keys(organization_id,user_id,operation,request_key,request_hash,response_json,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)",
            this.org,
            this.actor.userId,
            receipt.operation,
            receipt.requestKey,
            receipt.requestHash,
            JSON.stringify(result),
            this.now,
            this.now + 86400000,
          );
          try {
            await batch(this.db, { organizationId: this.org, version }, this.writes);
          } catch (e) {
            if (e instanceof Error && /CHECK constraint failed: ok=1/i.test(e.message))
              throw new ApiError("CONCURRENT_WRITE");
            throw e;
          }
          return result;
        },
      },
    );
  }
}
