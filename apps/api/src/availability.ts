import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { v7 } from "uuid";
import { z } from "zod";
import { idSchema, paginationQuerySchema } from "@ordo/contracts";
import {
  AvailabilityResultSchema,
  RecurringInputSchema,
  RecurringDaySchema,
  OverrideInputSchema,
  ReasonInputSchema,
  EffectiveDaySchema,
  type AvailabilityDay,
  type RecurringDay,
  type EffectiveDay,
} from "@ordo/contracts/dto";
import { guardedWrite, readVersion } from "@ordo/database";
import type { Actor, requireAccess } from "./access.js";
import type { createApi } from "./index.js";
import { identity } from "./profile.js";
import { ApiError } from "./errors.js";
import { resourceETag, guardedWrite as guardRequest } from "./write-guards.js";
import { validate } from "./validate.js";

type Range = { dateFrom: string; dateTo: string };
type Selection = Range | { asOf: string };
type Plan = { weekly: RecurringDay[]; exceptions: Map<string, AvailabilityDay> };
type Change =
  | z.infer<typeof RecurringInputSchema>
  | z.infer<typeof OverrideInputSchema>
  | z.infer<typeof ReasonInputSchema>;
const range = z.strictObject({ dateFrom: z.iso.date(), dateTo: z.iso.date() });
const path = z.strictObject({ employeeId: idSchema });
const dayMs = 86400000;
export function dates(sel: Range) {
  const from = Date.parse(sel.dateFrom);
  const count = 1 + (Date.parse(sel.dateTo) - from) / dayMs;
  if (count < 1 || count > 31) throw new ApiError("VALIDATION_FAILED");
  return Array.from({ length: count }, (_, i) => new Date(from + i * dayMs).toISOString().slice(0, 10));
}
function valid(day: AvailabilityDay) {
  if ((day.type === "PARTIAL") !== day.windows.length > 0) throw new ApiError("VALIDATION_FAILED");
  day.windows.sort((a, b) => a.startMinute - b.startMinute);
  let end = 0;
  for (const window of day.windows) {
    if (window.startMinute < end || window.endMinute <= window.startMinute)
      throw new ApiError("VALIDATION_FAILED");
    end = window.endMinute;
  }
}
export function effective(plan: Plan, localDate: string): EffectiveDay {
  const override = plan.exceptions.get(localDate);
  if (override) return { localDate, source: "OVERRIDE", availability: override };
  const weekday = new Date(localDate).getUTCDay() || 7;
  const day = plan.weekly.find(
    (d) =>
      d.dayOfWeek === weekday &&
      d.effectiveFrom <= localDate &&
      (!d.effectiveUntil || localDate < d.effectiveUntil),
  );
  return day
    ? { localDate, source: "RECURRING", availability: day.availability }
    : { localDate, source: "UNSET", availability: null };
}

async function authorize(db: D1Database, actor: Actor, id: string, change?: Change) {
  const me = await identity(db, actor);
  const target = await db
    .prepare(
      `SELECT e.user_id,m.store_id FROM employee_profiles e
 JOIN users u ON u.id=e.user_id AND u.status IN ('ACTIVE','INVITED')
 JOIN employee_store_assignments m ON m.employee_id=e.id AND m.status='ACTIVE'
 JOIN stores s ON s.id=m.store_id AND s.status='ACTIVE'
 WHERE e.id=? AND e.organization_id=? AND e.employment_status='ACTIVE'`,
    )
    .bind(id, actor.organizationId)
    .all<{ user_id: string; store_id: string }>();
  const rows = target.results;
  if (!rows.length) throw new ApiError("RESOURCE_NOT_FOUND");
  const self = me.employeeId === id;
  const scope = me.adminStoreScope;
  const allowed = (store: string) => scope.allStores || scope.storeIds.includes(store);
  if (!self) {
    if (!(change ? rows.every((r) => allowed(r.store_id)) : rows.some((r) => allowed(r.store_id))))
      throw new ApiError("RESOURCE_NOT_FOUND");
    if (!me.permissions.includes(change ? "availability.update" : "availability.read"))
      throw new ApiError("FORBIDDEN");
    if (change && !change.reason?.trim()) throw new ApiError("VALIDATION_FAILED");
  }
  return {
    self,
    userId: rows[0].user_id,
    canSeeShift: (storeId: string) => self || (me.permissions.includes("schedule.read") && allowed(storeId)),
  };
}

export async function load(db: D1Database, org: string, id: string, sel: Selection, writing = false) {
  const from = "asOf" in sel ? sel.asOf : sel.dateFrom;
  const to = "asOf" in sel ? (writing ? "9999-12-31" : "") : sel.dateTo;
  const [weekly, exceptions] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT r.day_of_week AS dayOfWeek,r.effective_from AS effectiveFrom,r.effective_until AS effectiveUntil,
    r.availability_type AS type,(SELECT json_group_array(json_object('startMinute',start_minute,'endMinute',end_minute) ORDER BY start_minute)
     FROM recurring_availability_windows WHERE availability_id=r.id) AS windows
    FROM recurring_availabilities r WHERE organization_id=? AND employee_id=? AND effective_from<=?
    AND (effective_until IS NULL OR effective_until>?) ORDER BY day_of_week,effective_from`,
      )
      .bind(org, id, "asOf" in sel ? from : to, from),
    db
      .prepare(
        `SELECT local_date,availability_type AS type,(SELECT json_group_array(json_object('startMinute',start_minute,'endMinute',end_minute) ORDER BY start_minute)
     FROM availability_override_windows WHERE availability_id=o.id) AS windows FROM availability_overrides o
    WHERE organization_id=? AND employee_id=? AND local_date BETWEEN ? AND ?`,
      )
      .bind(org, id, from, to),
  ]);
  const plan: Plan = {
    weekly: weekly.results.map(({ type, windows, ...row }) =>
      RecurringDaySchema.parse({ ...row, availability: { type, windows: JSON.parse(String(windows)) } }),
    ),
    exceptions: new Map(),
  };
  for (const row of exceptions.results)
    plan.exceptions.set(
      String(row.local_date),
      OverrideInputSchema.parse({
        availability: { type: row.type, windows: JSON.parse(String(row.windows)) },
      }).availability,
    );
  return plan;
}

function view(plan: Plan, sel: Selection) {
  return "asOf" in sel
    ? plan.weekly
    : dates(sel).map((date) => EffectiveDaySchema.parse(effective(plan, date)));
}
function scope(actor: Actor, id: string, sel: Selection) {
  return { ...actor, resource: "availability", selector: { employeeId: id, ...sel } };
}
async function read(
  db: D1Database,
  actor: Actor,
  id: string,
  sel: Selection,
  page: { cursor?: string; limit?: number },
) {
  if ("dateFrom" in sel) dates(sel);
  const { version } = await readVersion(db, actor.organizationId);
  await authorize(db, actor, id);
  const etag = await resourceETag(scope(actor, id, sel), version);
  const rows = view(await load(db, actor.organizationId, id, sel), sel);
  const key = (r: RecurringDay | EffectiveDay) =>
    etag.slice(1, -1) + "." + ("localDate" in r ? r.localDate : r.dayOfWeek);
  const start = page.cursor ? rows.findIndex((r) => key(r) === page.cursor) + 1 : 0;
  if (page.cursor && !start) throw new ApiError("BAD_REQUEST");
  const data = rows.slice(start, start + (page.limit ?? 50));
  return { etag, data, meta: { nextCursor: start + data.length < rows.length ? key(data.at(-1)!) : null } };
}

// Paris offsets change at a UTC hour boundary. Evaluate actual hours separately
// so missing local minutes and repeated fall-back hours are never invented.
const paris = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});
export function* localSegments(start: number, end: number) {
  const hour = 3600000;
  for (let at = start; at < end; ) {
    const base = Math.floor(at / hour) * hour;
    const next = Math.min(end, base + hour);
    const parts = paris.formatToParts(base);
    const value = (type: string) => parts.find((p) => p.type === type)!.value;
    const minute = Number(value("hour")) * 60;
    yield {
      date: value("year") + "-" + value("month") + "-" + value("day"),
      start: minute + (at - base) / 60000,
      end: minute + (next - base) / 60000,
    };
    at = next;
  }
}
export function covered(day: AvailabilityDay | null, start: number, end: number) {
  if (day?.type === "AVAILABLE") return true;
  if (day?.type !== "PARTIAL") return false;
  for (const w of day.windows) {
    if (w.startMinute > start) break;
    start = Math.max(start, w.endMinute);
    if (start >= end) return true;
  }
  return false;
}
async function conflicts(db: D1Database, org: string, id: string, sel: Selection, plan: Plan) {
  const from = "asOf" in sel ? sel.asOf : sel.dateFrom;
  const to = "asOf" in sel ? "9999-12-31" : sel.dateTo;
  const rows = await db
    .prepare(
      `SELECT s.id,s.store_id,r.start_at,r.end_at FROM shifts s
 JOIN shift_revisions r ON s.published_revision_id=r.id AND r.shift_id=s.id
 WHERE s.organization_id=? AND r.employee_id=? AND r.kind='ASSIGNED' AND r.end_at>? AND r.start_at<? ORDER BY r.start_at`,
    )
    .bind(org, id, Date.parse(from) - dayMs, Date.parse(to) + dayMs)
    .all<{ id: string; store_id: string; start_at: number; end_at: number }>();
  const result = [];
  for (const row of rows.results) {
    for (const segment of localSegments(row.start_at, row.end_at)) {
      const date = segment.date;
      if (date < from || date > to) continue;
      const day = effective(plan, date);
      if ("asOf" in sel && day.source !== "RECURRING") continue;
      if (!covered(day.availability, segment.start, segment.end)) {
        result.push({
          store: row.store_id,
          shiftId: row.id,
          localDate: date,
          code: day.availability ? "AVAILABILITY_CONFLICT" : "AVAILABILITY_UNSET",
        });
        break;
      }
    }
  }
  return result;
}

async function changeAvailability(
  db: D1Database,
  actor: Actor,
  id: string,
  sel: Selection,
  input: Change,
  headers: Headers,
) {
  const org = actor.organizationId;
  const target = scope(actor, id, sel);
  let access: Awaited<ReturnType<typeof authorize>>;
  const result = await guardRequest(
    {
      scope: target,
      mode: "version",
      headers,
      input,
      operationId:
        "days" in input ? "setRecurring" : "availability" in input ? "setOverride" : "removeOverride",
      targetPath: "/api/v1/employees/" + id + "/availability",
    },
    {
      async authorizeAndReadVersion() {
        const snapshot = await readVersion(db, org);
        access = await authorize(db, actor, id, input);
        return snapshot.version;
      },
      async lookup() {
        return null;
      },
      async commit(version) {
        const expected = { organizationId: org, version };
        if ("dateFrom" in sel) dates(sel);
        const plan = await load(db, org, id, sel, true);
        const before = view(plan, sel);
        const now = Date.now();
        const stmts: D1PreparedStatement[] = [];
        const add = (sql: string, ...args: unknown[]) => stmts.push(db.prepare(sql).bind(...args));
        const reason = input.reason?.trim() || null;
        if ("days" in input) {
          const from = input.effectiveFrom;
          if (new Set(input.days.map((d) => d.dayOfWeek)).size !== 7) throw new ApiError("VALIDATION_FAILED");
          input.days.forEach((d) => valid(d.availability));
          const next = await db
            .prepare(
              `SELECT day_of_week,min(effective_from) AS start FROM recurring_availabilities
     WHERE employee_id=? AND effective_from>? GROUP BY day_of_week`,
            )
            .bind(id, from)
            .all<{ day_of_week: number; start: string }>();
          plan.weekly = input.days.map((d) => ({
            ...d,
            effectiveFrom: from,
            effectiveUntil:
              next.results.find((r) => r.day_of_week === d.dayOfWeek)?.start ??
              plan.weekly.find((old) => old.dayOfWeek === d.dayOfWeek)?.effectiveUntil ??
              null,
          }));
          add(
            "DELETE FROM recurring_availability_windows WHERE availability_id IN (SELECT id FROM recurring_availabilities WHERE employee_id=? AND effective_from=?)",
            id,
            from,
          );
          add("DELETE FROM recurring_availabilities WHERE employee_id=? AND effective_from=?", id, from);
          add(
            "UPDATE recurring_availabilities SET effective_until=?,updated_at=? WHERE employee_id=? AND effective_from<? AND (effective_until IS NULL OR effective_until>?)",
            from,
            now,
            id,
            from,
            from,
          );
          for (const d of plan.weekly) {
            const key = v7();
            add(
              `INSERT INTO recurring_availabilities(id,organization_id,employee_id,day_of_week,availability_type,effective_from,effective_until,updated_by,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
              key,
              org,
              id,
              d.dayOfWeek,
              d.availability.type,
              from,
              d.effectiveUntil,
              actor.userId,
              now,
              now,
            );
            if (d.availability.windows.length)
              add(
                `INSERT INTO recurring_availability_windows(id,organization_id,availability_id,start_minute,end_minute)
       SELECT json_extract(value,'$.id'),?,?,json_extract(value,'$.startMinute'),json_extract(value,'$.endMinute') FROM json_each(?)`,
                org,
                key,
                JSON.stringify(d.availability.windows.map((w) => ({ ...w, id: v7() }))),
              );
          }
        } else if ("dateFrom" in sel) {
          const { dateFrom, dateTo } = sel;
          add(
            "DELETE FROM availability_override_windows WHERE availability_id IN (SELECT id FROM availability_overrides WHERE employee_id=? AND local_date BETWEEN ? AND ?)",
            id,
            dateFrom,
            dateTo,
          );
          add(
            "DELETE FROM availability_overrides WHERE employee_id=? AND local_date BETWEEN ? AND ?",
            id,
            dateFrom,
            dateTo,
          );
          const days = dates(sel);
          days.forEach((date) => plan.exceptions.delete(date));
          if ("availability" in input) {
            const day = input.availability;
            valid(day);
            const parents = days.map((date) => ({ date, id: v7() }));
            days.forEach((date) => plan.exceptions.set(date, day));
            add(
              `INSERT INTO availability_overrides(id,organization_id,employee_id,local_date,availability_type,note,updated_by,created_at,updated_at)
       SELECT json_extract(value,'$.id'),?,?,json_extract(value,'$.date'),?,?,?,?,? FROM json_each(?)`,
              org,
              id,
              day.type,
              reason,
              actor.userId,
              now,
              now,
              JSON.stringify(parents),
            );
            if (day.windows.length)
              add(
                `INSERT INTO availability_override_windows(id,organization_id,availability_id,start_minute,end_minute)
       SELECT json_extract(value,'$.id'),?,json_extract(value,'$.parent'),json_extract(value,'$.startMinute'),json_extract(value,'$.endMinute') FROM json_each(?)`,
                org,
                JSON.stringify(
                  parents.flatMap((p) => day.windows.map((w) => ({ ...w, parent: p.id, id: v7() }))),
                ),
              );
          }
        }
        const clashes = await conflicts(db, org, id, sel, plan);
        const audit = v7();
        add(
          `INSERT INTO audit_logs(id,organization_id,actor_user_id,action,entity_type,entity_id,before_json,after_json,reason,created_at)
  VALUES(?,?,?,?, 'availability',?,?,?,?,?)`,
          audit,
          org,
          actor.userId,
          "days" in input ? "SET_RECURRING" : "availability" in input ? "SET_OVERRIDE" : "REMOVE_OVERRIDE",
          id,
          JSON.stringify(before),
          JSON.stringify(view(plan, sel)),
          reason,
          now,
        );
        if (!access.self || clashes.length)
          add(
            `INSERT INTO notifications(id,organization_id,user_id,type,payload,resource_type,resource_id,dedupe_key,created_at)
 VALUES(?,?,?,?,?,'availability',?,?,?)`,
            v7(),
            org,
            access.userId,
            clashes.length ? "AVAILABILITY_CONFLICT" : "AVAILABILITY_UPDATED",
            JSON.stringify({ selection: sel, conflict: clashes.length > 0 }),
            id,
            audit,
            now,
          );
        const etag = await resourceETag(target, expected.version + 1);
        const data = AvailabilityResultSchema.parse({
          version: etag.slice(1, -1),
          conflicts: clashes
            .filter((r) => access.canSeeShift(r.store))
            .map(({ shiftId, localDate, code }) => ({ shiftId, localDate, code })),
        });
        try {
          await guardedWrite(db, expected, stmts);
        } catch (e) {
          if (e instanceof Error && /CHECK constraint failed: ok=1/i.test(e.message)) return "conflict";
          throw e;
        }
        return { status: 200, body: { data }, etag };
      },
    },
  );
  return result;
}

export function registerAvailability(
  app: ReturnType<typeof createApi>,
  access: ReturnType<typeof requireAccess>,
  db: D1Database,
) {
  const base = "/api/v1/employees/:employeeId/availability";
  app.get(
    base + "/recurring",
    access,
    validate("param", path),
    validate("query", paginationQuerySchema.extend({ asOf: z.iso.date() })),
    async (c) => {
      const { asOf, ...page } = c.req.valid("query");
      const { etag, ...body } = await read(db, c.var.actor, c.req.valid("param").employeeId, { asOf }, page);
      c.header("ETag", etag);
      return c.json(body);
    },
  );
  app.get(
    base,
    access,
    validate("param", path),
    validate("query", paginationQuerySchema.extend(range.shape)),
    async (c) => {
      const { dateFrom, dateTo, ...page } = c.req.valid("query");
      const { etag, ...body } = await read(
        db,
        c.var.actor,
        c.req.valid("param").employeeId,
        { dateFrom, dateTo },
        page,
      );
      c.header("ETag", etag);
      return c.json(body);
    },
  );
  app.put(
    base + "/recurring",
    access,
    validate("param", path),
    validate("json", RecurringInputSchema),
    async (c) => {
      const input = c.req.valid("json");
      const { etag, body } = await changeAvailability(
        db,
        c.var.actor,
        c.req.valid("param").employeeId,
        { asOf: input.effectiveFrom },
        input,
        c.req.raw.headers,
      );
      c.header("ETag", etag);
      return c.json(body);
    },
  );
  for (const method of ["put", "delete"] as const) {
    const schema = method === "put" ? OverrideInputSchema : ReasonInputSchema;
    app[method](
      base + "/overrides",
      access,
      validate("param", path),
      validate("query", range),
      validate("json", schema),
      async (c) => {
        const { etag, body } = await changeAvailability(
          db,
          c.var.actor,
          c.req.valid("param").employeeId,
          c.req.valid("query"),
          c.req.valid("json"),
          c.req.raw.headers,
        );
        c.header("ETag", etag);
        return c.json(body);
      },
    );
    app[method](
      base + "/overrides/:date",
      access,
      validate("param", path.extend({ date: z.iso.date() })),
      validate("json", schema),
      async (c) => {
        const { employeeId, date } = c.req.valid("param");
        const { etag, body } = await changeAvailability(
          db,
          c.var.actor,
          employeeId,
          { dateFrom: date, dateTo: date },
          c.req.valid("json"),
          c.req.raw.headers,
        );
        c.header("ETag", etag);
        return c.json(body);
      },
    );
  }
}
