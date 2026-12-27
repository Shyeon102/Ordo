import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { v7 } from "uuid";
import { z } from "zod";
import { idSchema, paginationQuerySchema } from "@ordo/contracts";
import {
  ScheduleTemplateInputSchema,
  ScheduleTemplateSchema,
  ShiftTemplateInputSchema,
  ShiftTemplateReplaceSchema,
  ShiftTemplateSchema,
  TemplateApplySchema,
  TemplateApplyResultSchema,
  type ScheduleTemplateInput,
  type ShiftTemplateInput,
} from "@ordo/contracts/dto";
import { guardedWrite as batch, requireChange } from "@ordo/database";
import type { createApi } from "./index.js";
import type { requireAccess } from "./access.js";
import { authorize, page, scheduleScope, type Context } from "./schedule.js";
import { localSegments } from "./availability.js";
import { validateAssignments } from "./schedule-validation.js";
import { validate } from "./validate.js";
import { ApiError } from "./errors.js";
import { guardedWrite, resourceETag } from "./write-guards.js";

const root = "/api/v1/stores/:storeId/";
const store = z.strictObject({ storeId: idSchema }),
  detail = store.extend({ templateId: idSchema });
type Kind = "shift-templates" | "schedule-templates";
const fixed = "schedule-templates";
const shift = "shift-templates";
function scope(ctx: Context, kind: Kind, id?: string) {
  return { ...ctx, resource: kind, selector: { storeId: ctx.storeId, templateId: id ?? null } };
}
async function rows(db: D1Database, ctx: Context, kind: Kind, id?: string) {
  const where = " WHERE organization_id=? AND store_id=?" + (id ? " AND id=?" : "") + " ORDER BY id";
  const args = [ctx.organizationId, ctx.storeId, ...(id ? [id] : [])];
  if (kind === shift) {
    const result = await db
      .prepare(
        "SELECT id,store_id storeId,name,start_minute startMinute,end_minute endMinute,color,status FROM shift_templates" +
          where,
      )
      .bind(...args)
      .all();
    return result.results.map((x) => ShiftTemplateSchema.parse(x));
  }
  const result = await db
    .prepare(
      `SELECT t.id,t.store_id storeId,t.name,
 (SELECT json_group_array(json_object('employeeId',employee_id,'dayOfWeek',day_of_week,'startMinute',start_minute,'endMinute',end_minute) ORDER BY id)
 FROM schedule_template_items WHERE schedule_template_id=t.id) items FROM schedule_templates t` + where,
    )
    .bind(...args)
    .all<{ items: string }>();
  return result.results.map((r) => ScheduleTemplateSchema.parse({ ...r, items: JSON.parse(r.items) }));
}
async function one(db: D1Database, ctx: Context, kind: Kind, id: string) {
  const [item] = await rows(db, ctx, kind, id);
  if (!item) throw new ApiError("RESOURCE_NOT_FOUND");
  return item;
}
const add = (date: string, n: number) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
// Accept exactly one occurrence of the requested wall minute, including on DST Sundays.
function resolve(date: string, minute: number) {
  const start = Date.parse(date) + minute * 60000;
  const matches = [1, 2]
    .map((n) => start - n * 3600000)
    .filter((at) => {
      const part = localSegments(at, at + 60000).next().value;
      return part && part.date === date && part.start === minute;
    });
  if (matches.length !== 1) throw new ApiError("INVALID_LOCAL_TIME");
  return matches[0]!;
}
async function apply(
  db: D1Database,
  ctx: Context,
  id: string,
  monday: string,
  stmts: D1PreparedStatement[],
  now: number,
) {
  const { organizationId: org, storeId, userId } = ctx;
  const template = ScheduleTemplateSchema.parse(await one(db, ctx, fixed, id));
  if (!template.items.length) throw new ApiError("VALIDATION_FAILED");
  const drafts = template.items.map((i) => {
    const date = add(monday, i.dayOfWeek - 1);
    const start = resolve(date, i.startMinute);
    const end = resolve(i.endMinute < i.startMinute ? add(date, 1) : date, i.endMinute);
    if (start <= now || end <= start) throw new ApiError("INVALID_INTERVAL");
    return { id: v7(), rev: v7(), date, employee: i.employeeId, start, end };
  });
  await validateAssignments(db, ctx, drafts, [], false);
  // All three statements use the same validated snapshot and run in the guarded D1 batch.
  const data = JSON.stringify(drafts);
  stmts.push(
    db
      .prepare(
        `INSERT INTO shifts(id,organization_id,store_id,local_date,created_by,created_at,updated_at)
 SELECT value->>'id',?,?,value->>'date',?,?,? FROM json_each(?)`,
      )
      .bind(org, storeId, userId, now, now, data),
    db
      .prepare(
        `INSERT INTO shift_revisions(id,organization_id,shift_id,employee_id,kind,start_at,end_at,created_by,created_at)
 SELECT value->>'rev',?,value->>'id',value->>'employee','ASSIGNED',value->>'start',value->>'end',?,? FROM json_each(?)`,
      )
      .bind(org, userId, now, data),
    db
      .prepare(
        `UPDATE shifts SET draft_revision_id=j.value->>'rev' FROM json_each(?) j
 WHERE shifts.organization_id=? AND shifts.store_id=? AND shifts.id=j.value->>'id' AND draft_revision_id IS NULL AND published_revision_id IS NULL`,
      )
      .bind(data, org, storeId),
    db.prepare("INSERT INTO transaction_assertions VALUES (?,changes()=?)").bind(v7(), drafts.length),
  );
  return drafts.map((d) => d.id);
}

async function save(
  db: D1Database,
  ctx: Context,
  id: string,
  input: ShiftTemplateInput | ScheduleTemplateInput,
  replace: boolean,
  stmts: D1PreparedStatement[],
  now: number,
) {
  const { organizationId: org, storeId, userId } = ctx;
  if (input.name != null && !input.name.trim()) throw new ApiError("VALIDATION_FAILED");
  if (!("items" in input)) {
    if (input.startMinute === input.endMinute) throw new ApiError("INVALID_INTERVAL");
    const data = ShiftTemplateSchema.parse({
      name: null,
      color: null,
      status: "ACTIVE",
      ...input,
      id,
      storeId,
    });
    const values = [data.name, data.startMinute, data.endMinute, data.color, data.status];
    if (replace)
      stmts.push(
        db
          .prepare(
            "UPDATE shift_templates SET name=?,start_minute=?,end_minute=?,color=?,status=?,updated_at=? WHERE organization_id=? AND store_id=? AND id=?",
          )
          .bind(...values, now, org, storeId, id),
        requireChange(db),
      );
    else
      stmts.push(
        db
          .prepare(
            "INSERT INTO shift_templates(id,organization_id,store_id,name,start_minute,end_minute,color,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
          )
          .bind(id, org, storeId, ...values, now, now),
      );
    return data;
  }
  if (input.items.some((i) => i.startMinute === i.endMinute)) throw new ApiError("INVALID_INTERVAL");
  const items = JSON.stringify(input.items.map((item) => ({ ...item, id: v7() })));
  const missing = await db
    .prepare(
      `SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
 SELECT 1 FROM employee_store_assignments a JOIN employee_profiles e ON e.id=a.employee_id JOIN users u ON u.id=e.user_id
 WHERE a.organization_id=? AND a.store_id=? AND a.employee_id=j.value->>'employeeId' AND a.status='ACTIVE' AND e.employment_status='ACTIVE' AND u.status IN ('ACTIVE','INVITED')) LIMIT 1`,
    )
    .bind(items, org, storeId)
    .first();
  if (missing) throw new ApiError("MEMBERSHIP_CONFLICT");
  if (replace)
    stmts.push(
      db
        .prepare(
          "UPDATE schedule_templates SET name=?,updated_at=? WHERE organization_id=? AND store_id=? AND id=?",
        )
        .bind(input.name, now, org, storeId, id),
      requireChange(db),
      db
        .prepare("DELETE FROM schedule_template_items WHERE organization_id=? AND schedule_template_id=?")
        .bind(org, id),
    );
  else
    stmts.push(
      db
        .prepare(
          "INSERT INTO schedule_templates(id,organization_id,store_id,name,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
        )
        .bind(id, org, storeId, input.name, userId, now, now),
    );
  stmts.push(
    db
      .prepare(
        `INSERT INTO schedule_template_items(id,organization_id,schedule_template_id,employee_id,day_of_week,start_minute,end_minute)
 SELECT value->>'id',?,?,value->>'employeeId',value->>'dayOfWeek',value->>'startMinute',value->>'endMinute' FROM json_each(?)`,
      )
      .bind(org, id, items),
  );
  return ScheduleTemplateSchema.parse({ ...input, id, storeId });
}
type Input = ShiftTemplateInput | ScheduleTemplateInput | { weekStart: string };
function mutate(
  db: D1Database,
  ctx: Context,
  kind: Kind,
  headers: Headers,
  input: Input,
  templateId?: string,
) {
  const { organizationId: org, storeId, userId } = ctx;
  const applying = "weekStart" in input;
  if (applying && new Date(input.weekStart).getUTCDay() !== 1) throw new ApiError("VALIDATION_FAILED");
  const target = applying
    ? scheduleScope(ctx, { dateFrom: input.weekStart, dateTo: add(input.weekStart, 6) })
    : scope(ctx, kind, templateId);
  const op = applying
    ? "applyScheduleTemplate"
    : (templateId ? "replace" : "create") + (kind === shift ? "ShiftTemplate" : "ScheduleTemplate");
  const schema = applying
    ? TemplateApplyResultSchema
    : kind === shift
      ? ShiftTemplateSchema
      : ScheduleTemplateSchema;
  const status = templateId ? (200 as const) : (201 as const);
  return guardedWrite(
    {
      scope: target,
      headers,
      input,
      operationId: op,
      mode: applying ? "both" : templateId ? "version" : "idempotent",
      targetPath:
        "/api/v1/stores/" +
        encodeURIComponent(storeId) +
        "/" +
        kind +
        (templateId ? "/" + encodeURIComponent(templateId) : "") +
        (applying ? "/apply" : ""),
    },
    {
      authorizeAndReadVersion: () =>
        authorize(db, ctx, applying ? "schedule.write" : "schedule.template.manage"),
      async lookup(key) {
        const row = await db
          .prepare(
            "SELECT request_hash,response_json FROM idempotency_keys WHERE organization_id=? AND user_id=? AND operation=? AND request_key=?",
          )
          .bind(org, userId, key.operation, key.requestKey)
          .first<{ request_hash: string; response_json: string }>();
        if (!row) return null;
        const saved = JSON.parse(row.response_json);
        return {
          requestHash: row.request_hash,
          result: { status, etag: saved.etag, body: { data: schema.parse(saved.body.data) } },
        };
      },
      async commit(version, receipt) {
        const now = Date.now(),
          id = templateId ?? v7(),
          stmts: D1PreparedStatement[] = [];
        const etag = await resourceETag(target, version + 1);
        const before = templateId && !applying ? await one(db, ctx, kind, id) : null;
        const data = applying
          ? {
              createdShiftIds: await apply(db, ctx, id, input.weekStart, stmts, now),
              version: etag.slice(1, -1),
            }
          : await save(db, ctx, id, input, !!templateId, stmts, now);
        const result = { status, body: { data }, etag: templateId ? etag : undefined };
        stmts.push(
          db
            .prepare(
              "INSERT INTO audit_logs(id,organization_id,actor_user_id,store_id,action,entity_type,entity_id,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
            )
            .bind(
              v7(),
              org,
              userId,
              storeId,
              op,
              kind,
              id,
              before ? JSON.stringify(before) : null,
              JSON.stringify(data),
              now,
            ),
        );
        if (receipt)
          stmts.push(
            db
              .prepare(
                "INSERT INTO idempotency_keys(organization_id,user_id,operation,request_key,request_hash,response_json,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)",
              )
              .bind(
                org,
                userId,
                receipt.operation,
                receipt.requestKey,
                receipt.requestHash,
                JSON.stringify(result),
                now,
                now + 86400000,
              ),
          );
        try {
          await batch(db, { organizationId: org, version }, stmts);
        } catch (e) {
          if (e instanceof Error && /CHECK constraint failed: ok=1/i.test(e.message)) return "conflict";
          throw e;
        }
        return result;
      },
    },
  );
}
export function registerTemplates(
  app: ReturnType<typeof createApi>,
  access: ReturnType<typeof requireAccess>,
  db: D1Database,
) {
  for (const kind of [shift, fixed] as const) {
    const path = root + kind;
    app.get(path, access, validate("param", store), validate("query", paginationQuerySchema), async (c) => {
      const ctx = { ...c.var.actor, ...c.req.valid("param") };
      const tag = await resourceETag(scope(ctx, kind), await authorize(db, ctx, "schedule.read"));
      const list = await rows(db, ctx, kind);
      c.header("ETag", tag);
      return c.json(page<{ id: string }>(list, tag, c.req.valid("query")));
    });
    app.get(path + "/:templateId", access, validate("param", detail), async (c) => {
      const { storeId, templateId } = c.req.valid("param"),
        ctx = { ...c.var.actor, storeId };
      const tag = await resourceETag(scope(ctx, kind, templateId), await authorize(db, ctx, "schedule.read"));
      const data = await one(db, ctx, kind, templateId);
      c.header("ETag", tag);
      return c.json({ data });
    });
    app.post(
      path,
      access,
      validate("param", store),
      validate("json", kind === shift ? ShiftTemplateInputSchema : ScheduleTemplateInputSchema),
      async (c) => {
        const result = await mutate(
          db,
          { ...c.var.actor, ...c.req.valid("param") },
          kind,
          c.req.raw.headers,
          c.req.valid("json"),
        );
        return c.json(result.body, 201);
      },
    );
    app.put(
      path + "/:templateId",
      access,
      validate("param", detail),
      validate("json", kind === shift ? ShiftTemplateReplaceSchema : ScheduleTemplateInputSchema),
      async (c) => {
        const { storeId, templateId } = c.req.valid("param");
        const result = await mutate(
          db,
          { ...c.var.actor, storeId },
          kind,
          c.req.raw.headers,
          c.req.valid("json"),
          templateId,
        );
        c.header("ETag", result.etag);
        return c.json(result.body);
      },
    );
  }
  app.post(
    root + fixed + "/:templateId/apply",
    access,
    validate("param", detail),
    validate("json", TemplateApplySchema),
    async (c) => {
      const { storeId, templateId } = c.req.valid("param");
      const result = await mutate(
        db,
        { ...c.var.actor, storeId },
        fixed,
        c.req.raw.headers,
        c.req.valid("json"),
        templateId,
      );
      c.header("ETag", result.etag);
      return c.json(result.body);
    },
  );
}
