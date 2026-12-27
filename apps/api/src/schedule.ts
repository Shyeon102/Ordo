import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { v7 } from "uuid";
import { z } from "zod";
import { idSchema, paginationQuerySchema } from "@ordo/contracts";
import {
  PublicationRangeSchema,
  PublicationInputSchema,
  PublicationSchema,
  PublicShiftSchema,
  ShiftInputSchema,
  ShiftReplaceSchema,
  ShiftSchema,
  type PublicationRange,
  type ShiftInput,
  type PublicationInput,
  type Shift,
} from "@ordo/contracts/dto";
import { guardedWrite as batch, readVersion, requireChange, publishDrafts } from "@ordo/database";
import type { Actor, requireAccess } from "./access.js";
import type { createApi } from "./index.js";
import { identity } from "./profile.js";
import { ApiError } from "./errors.js";
import { validate } from "./validate.js";
import { guardedWrite, resourceETag } from "./write-guards.js";
import { dates } from "./availability.js";
import {
  assignee,
  interval,
  localDate,
  publicationPlan,
  shifts,
  validateResult,
} from "./schedule-validation.js";

const store = z.strictObject({ storeId: idSchema });
const detail = store.extend({ shiftId: idSchema });
const query = paginationQuerySchema.extend(PublicationRangeSchema.shape);
const base = "/api/v1/stores/:storeId";
export type Context = Actor & { storeId: string };
type Permission = "schedule.template.manage" | "schedule.read" | "schedule.write" | "schedule.publish";
export async function authorize(db: D1Database, ctx: Context, key: Permission, roster = false) {
  const { version } = await readVersion(db, ctx.organizationId);
  const me = await identity(db, ctx);
  if (roster && me.employeeStoreIds.includes(ctx.storeId)) return version;
  if (!me.permissions.includes(key)) throw new ApiError("FORBIDDEN");
  if (
    !(me.adminStoreScope.allStores || me.adminStoreScope.storeIds.includes(ctx.storeId)) ||
    !(await db
      .prepare("SELECT 1 FROM stores WHERE organization_id=? AND id=? AND status='ACTIVE'")
      .bind(ctx.organizationId, ctx.storeId)
      .first())
  )
    throw new ApiError("RESOURCE_NOT_FOUND");
  return version;
}
export function scheduleScope(ctx: Context, range: PublicationRange) {
  dates(range);
  return { ...ctx, resource: "schedule", selector: { storeId: ctx.storeId, ...range } };
}
function shiftScope(ctx: Context, shiftId: string) {
  return { ...ctx, resource: "shift", selector: { storeId: ctx.storeId, shiftId } };
}
async function one(db: D1Database, ctx: Context, shiftId: string) {
  const [row] = await shifts(db, ctx.organizationId, { storeId: ctx.storeId, shiftId });
  if (!row) throw new ApiError("RESOURCE_NOT_FOUND");
  return row;
}
export function page<T extends { id: string }>(
  rows: T[],
  etag: string,
  { limit = 50, cursor }: { limit?: number; cursor?: string },
) {
  const key = (row: T) => etag.slice(1, -1) + "." + encodeURIComponent(row.id);
  const start = cursor ? rows.findIndex((r) => key(r) === cursor) + 1 : 0;
  if (cursor && !start) throw new ApiError("BAD_REQUEST");
  const data = rows.slice(start, start + limit);
  return { data, meta: { nextCursor: start + data.length < rows.length ? key(data.at(-1)!) : null } };
}
function visible(rows: Shift[]) {
  return rows.map(({ id, storeId, published }) => {
    if (!published) throw new ApiError("INVALID_STATE");
    const { employeeId, employeeName, color, startAt, endAt } = published;
    return PublicShiftSchema.parse({ id, storeId, employeeId, employeeName, color, startAt, endAt });
  });
}

// The validator already binds actor, tenant, store, range and write version.
// Sign a separate purpose-specific message so an ETag alone cannot pass.
async function signingContext(secret: string, etag: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  return { key, message: enc.encode("ordo.schedule.check.v1:" + etag) };
}
async function proof(secret: string, etag: string) {
  const { key, message } = await signingContext(secret, etag);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, message))));
}
async function validProof(secret: string, etag: string, token: string) {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(token)) return false;
  const bytes = atob(token);
  if (btoa(bytes) !== token) return false;
  const { key, message } = await signingContext(secret, etag);
  return crypto.subtle.verify(
    "HMAC",
    key,
    Uint8Array.from(bytes, (c) => c.charCodeAt(0)),
    message,
  );
}

type Edit =
  | { op: "createShift"; input: ShiftInput }
  | { op: "replaceDraft"; id: string; input: ShiftInput }
  | { op: "cancelDraft"; id: string; input: null };
async function draft(
  db: D1Database,
  ctx: Context,
  edit: Edit,
  statements: D1PreparedStatement[],
  now: number,
) {
  const { organizationId: org, storeId, userId } = ctx;
  const old = edit.op === "createShift" ? null : await one(db, ctx, edit.id);
  const previous = old?.draft ?? old?.published;
  if ([previous, old?.published].some((r) => r && Date.parse(r.startAt) <= now))
    throw new ApiError("INVALID_STATE");
  if (edit.op === "cancelDraft" && previous?.kind !== "ASSIGNED") throw new ApiError("INVALID_STATE");
  const input = edit.input ?? previous!;
  const { start, end } = interval(input.startAt, input.endAt);
  const date = localDate(start);
  if (start <= now || (old && old.localDate !== date)) throw new ApiError("INVALID_INTERVAL");
  const template = input.shiftTemplateId ?? null;
  if (
    edit.input &&
    template !== null &&
    !(await db
      .prepare(
        "SELECT 1 FROM shift_templates WHERE organization_id=? AND store_id=? AND id=? AND status='ACTIVE'",
      )
      .bind(org, storeId, template)
      .first())
  )
    throw new ApiError("RESOURCE_NOT_FOUND");
  const employee = edit.input
    ? await assignee(db, ctx, input.employeeId)
    : { employeeName: previous!.employeeName, color: previous!.color };
  const id = old?.id ?? v7();
  const data = ShiftSchema.parse({
    id,
    storeId,
    localDate: date,
    published: old?.published ?? null,
    draft: {
      id: v7(),
      employeeId: input.employeeId,
      ...employee,
      startAt: new Date(start).toISOString(),
      endAt: new Date(end).toISOString(),
      shiftTemplateId: template,
      kind: edit.input ? "ASSIGNED" : "CANCELLED",
      note: input.note ?? null,
    },
  });
  await validateResult(db, ctx, [data], false);
  const r = data.draft!;
  if (!old)
    statements.push(
      db
        .prepare(
          "INSERT INTO shifts(id,organization_id,store_id,local_date,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
        )
        .bind(id, org, storeId, date, userId, now, now),
    );
  statements.push(
    db
      .prepare(
        "INSERT INTO shift_revisions(id,organization_id,shift_id,employee_id,shift_template_id,kind,start_at,end_at,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
      )
      .bind(r.id, org, id, r.employeeId, template, r.kind, start, end, r.note, userId, now),
    db
      .prepare(
        "UPDATE shifts SET draft_revision_id=?,updated_at=? WHERE organization_id=? AND store_id=? AND id=? AND draft_revision_id IS ? AND published_revision_id IS ?",
      )
      .bind(r.id, now, org, storeId, id, old?.draft?.id ?? null, old?.published?.id ?? null),
    requireChange(db),
  );
  return data;
}

async function publish(
  db: D1Database,
  ctx: Context,
  range: PublicationRange,
  statements: D1PreparedStatement[],
  now: number,
) {
  const { organizationId: org, storeId, userId } = ctx;
  const drafts = await publicationPlan(db, ctx, range);
  const id = v7();
  statements.push(
    db
      .prepare(
        "INSERT INTO schedule_publications(id,organization_id,store_id,date_from,date_to,published_by,published_at) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(id, org, storeId, range.dateFrom, range.dateTo, userId, now),
    ...publishDrafts(
      db,
      org,
      id,
      drafts.map((s) => ({ shiftId: s.id, revisionId: s.draft!.id })),
      now,
    ),
  );
  // Include prior recipients on reassignment and cancellation. No notes or roster in payloads.
  const recipients = new Set<string>();
  for (const s of drafts)
    for (const r of [s.draft, s.published]) if (r?.kind === "ASSIGNED") recipients.add(r.employeeId);
  const targets = [...recipients].map((employee) => ({ employee, notification: v7() }));
  const subscriptions = await db
    .prepare(
      `SELECT s.id FROM push_subscriptions s JOIN employee_profiles e ON e.user_id=s.user_id
 JOIN notification_preferences p ON p.user_id=s.user_id AND p.push_enabled=1
 WHERE s.organization_id=? AND e.id IN (SELECT value FROM json_each(?))`,
    )
    .bind(org, JSON.stringify([...recipients]))
    .all<{ id: string }>();
  const queue = subscriptions.results.map(({ id }) => ({ subscription: id, job: v7() }));
  statements.push(
    db
      .prepare(
        `INSERT INTO notifications(id,organization_id,user_id,type,payload,resource_type,resource_id,dedupe_key,created_at)
 SELECT j.value->>'notification',e.organization_id,e.user_id,'SCHEDULE_PUBLISHED',?,'schedule_publication',?,?,?
 FROM json_each(?) j JOIN employee_profiles e ON e.id=j.value->>'employee' WHERE e.organization_id=?`,
      )
      .bind(JSON.stringify({ storeId, ...range }), id, id, now, JSON.stringify(targets), org),
    db
      .prepare(
        `INSERT INTO notification_outbox(id,organization_id,notification_id,subscription_id,attempts,next_attempt_at,created_at,updated_at)
 SELECT j.value->>'job',n.organization_id,n.id,s.id,0,?,?,? FROM notifications n
 JOIN notification_preferences p ON p.user_id=n.user_id AND p.push_enabled=1
 JOIN push_subscriptions s ON s.user_id=n.user_id AND s.organization_id=n.organization_id
 JOIN json_each(?) j ON s.id=j.value->>'subscription'
 WHERE n.organization_id=? AND n.resource_type='schedule_publication' AND n.resource_id=?`,
      )
      .bind(now, now, now, JSON.stringify(queue), org, id),
  );
  return PublicationSchema.parse({
    id,
    storeId,
    ...range,
    publishedAt: new Date(now).toISOString(),
    changedShiftIds: drafts.map((s) => s.id),
  });
}

type Operation = Edit | { op: "publishSchedule"; input: PublicationInput; secret: string };
function mutate(db: D1Database, ctx: Context, operation: Operation, headers: Headers) {
  const { organizationId: org, userId, storeId } = ctx;
  const range =
    operation.op === "publishSchedule"
      ? { dateFrom: operation.input.dateFrom, dateTo: operation.input.dateTo }
      : null;
  const creating = operation.op === "createShift";
  const scope = range ? scheduleScope(ctx, range) : shiftScope(ctx, "id" in operation ? operation.id : "");
  return guardedWrite(
    {
      scope,
      headers,
      mode: creating ? "idempotent" : range ? "both" : "version",
      operationId: operation.op,
      targetPath:
        base.replace(":storeId", encodeURIComponent(storeId)) +
        (range ? "/schedule/publications" : "/shifts"),
      input: operation.input,
    },
    {
      authorizeAndReadVersion: () => authorize(db, ctx, range ? "schedule.publish" : "schedule.write"),
      async lookup(key) {
        const row = await db
          .prepare(
            "SELECT request_hash,response_json FROM idempotency_keys WHERE organization_id=? AND user_id=? AND operation=? AND request_key=?",
          )
          .bind(org, userId, key.operation, key.requestKey)
          .first<{ request_hash: string; response_json: string }>();
        if (!row) return null;
        const saved = JSON.parse(row.response_json);
        const data = range ? PublicationSchema.parse(saved.body.data) : ShiftSchema.parse(saved.body.data);
        return { requestHash: row.request_hash, result: { status: 201, body: { data }, etag: saved.etag } };
      },
      async commit(version, receipt) {
        const now = Date.now(),
          stmts: D1PreparedStatement[] = [];
        if (
          operation.op === "publishSchedule" &&
          !(await validProof(
            operation.secret,
            await resourceETag(scope, version),
            operation.input.validationToken,
          ))
        )
          throw new ApiError("CONFLICT");
        const data =
          operation.op === "publishSchedule"
            ? await publish(db, ctx, range!, stmts, now)
            : await draft(db, ctx, operation, stmts, now);
        const result = {
          status: creating || range ? (201 as const) : (200 as const),
          body: { data },
          etag: creating ? undefined : await resourceETag(scope, version + 1),
        };
        stmts.push(
          db
            .prepare(
              "INSERT INTO audit_logs(id,organization_id,actor_user_id,store_id,action,entity_type,entity_id,after_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
            )
            .bind(
              v7(),
              org,
              userId,
              storeId,
              operation.op,
              range ? "schedule_publication" : "shift",
              data.id,
              JSON.stringify("draft" in data ? { revisionId: data.draft?.id } : data),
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
export function registerSchedule(
  app: ReturnType<typeof createApi>,
  access: ReturnType<typeof requireAccess>,
  db: D1Database,
  secret: string,
) {
  for (const roster of [false, true]) {
    app.get(
      base + (roster ? "/published-schedule" : "/schedule"),
      access,
      validate("param", store),
      validate("query", query),
      async (c) => {
        const ctx = { ...c.var.actor, ...c.req.valid("param") };
        const { cursor, limit, ...range } = c.req.valid("query");
        const version = await authorize(db, ctx, "schedule.read", roster);
        const scope = scheduleScope(ctx, range);
        const tag = await resourceETag(roster ? { ...scope, resource: "published" } : scope, version);
        const rows = await shifts(db, ctx.organizationId, {
          storeId: ctx.storeId,
          range,
          publicOnly: roster,
        });
        c.header("ETag", tag);
        return c.json(
          roster ? page(visible(rows), tag, { cursor, limit }) : page(rows, tag, { cursor, limit }),
        );
      },
    );
  }
  app.get("/api/v1/me/schedule", access, validate("query", query), async (c) => {
    const actor = c.var.actor;
    const { version } = await readVersion(db, actor.organizationId);
    const { employeeId } = await identity(db, actor);
    if (!employeeId) throw new ApiError("FORBIDDEN");
    const { cursor, limit, ...range } = c.req.valid("query");
    dates(range);
    const tag = await resourceETag(
      { ...actor, resource: "my-schedule", selector: { employeeId, ...range } },
      version,
    );
    c.header("ETag", tag);
    return c.json(
      page(visible(await shifts(db, actor.organizationId, { employeeId, range, publicOnly: true })), tag, {
        cursor,
        limit,
      }),
    );
  });
  app.get(base + "/shifts/:shiftId", access, validate("param", detail), async (c) => {
    const { shiftId, storeId } = c.req.valid("param");
    const ctx = { ...c.var.actor, storeId };
    const version = await authorize(db, ctx, "schedule.read");
    const data = await one(db, ctx, shiftId);
    c.header("ETag", await resourceETag(shiftScope(ctx, shiftId), version));
    return c.json({ data });
  });
  app.post(
    base + "/shifts",
    access,
    validate("param", store),
    validate("json", ShiftInputSchema),
    async (c) => {
      const result = await mutate(
        db,
        { ...c.var.actor, ...c.req.valid("param") },
        { op: "createShift", input: c.req.valid("json") },
        c.req.raw.headers,
      );
      return c.json(result.body, 201);
    },
  );
  app.put(
    base + "/shifts/:shiftId",
    access,
    validate("param", detail),
    validate("json", ShiftReplaceSchema),
    async (c) => {
      const { shiftId, storeId } = c.req.valid("param");
      const result = await mutate(
        db,
        { ...c.var.actor, storeId },
        { op: "replaceDraft", id: shiftId, input: c.req.valid("json") },
        c.req.raw.headers,
      );
      c.header("ETag", result.etag);
      return c.json(result.body);
    },
  );
  app.delete(base + "/shifts/:shiftId", access, validate("param", detail), async (c) => {
    const { shiftId, storeId } = c.req.valid("param");
    const result = await mutate(
      db,
      { ...c.var.actor, storeId },
      { op: "cancelDraft", id: shiftId, input: null },
      c.req.raw.headers,
    );
    c.header("ETag", result.etag);
    return c.json(result.body);
  });
  app.post(
    base + "/schedule/publication-checks",
    access,
    validate("param", store),
    validate("json", PublicationRangeSchema),
    async (c) => {
      const ctx = { ...c.var.actor, ...c.req.valid("param") };
      const range = c.req.valid("json");
      const scope = scheduleScope(ctx, range);
      const result = await guardedWrite(
        {
          scope,
          headers: c.req.raw.headers,
          mode: "version",
          operationId: "validatePublication",
          targetPath: c.req.path,
          input: range,
        },
        {
          authorizeAndReadVersion: () => authorize(db, ctx, "schedule.publish"),
          async lookup() {
            return null;
          },
          async commit(version) {
            await publicationPlan(db, ctx, range);
            if ((await readVersion(db, ctx.organizationId)).version !== version)
              throw new ApiError("STALE_VERSION");
            return {
              status: 200,
              body: { data: { validationToken: await proof(secret, await resourceETag(scope, version)) } },
            };
          },
        },
      );
      return c.json(result.body);
    },
  );
  app.post(
    base + "/schedule/publications",
    access,
    validate("param", store),
    validate("json", PublicationInputSchema),
    async (c) => {
      const result = await mutate(
        db,
        { ...c.var.actor, ...c.req.valid("param") },
        { op: "publishSchedule", input: c.req.valid("json"), secret },
        c.req.raw.headers,
      );
      c.header("ETag", result.etag);
      return c.json(result.body, 201);
    },
  );
  app.get(
    base + "/schedule/publications",
    access,
    validate("param", store),
    validate("query", paginationQuerySchema),
    async (c) => {
      const ctx = { ...c.var.actor, ...c.req.valid("param") };
      const version = await authorize(db, ctx, "schedule.read");
      const tag = await resourceETag({ ...ctx, resource: "publications", selector: ctx.storeId }, version);
      const rows = await db
        .prepare(
          `SELECT p.id,p.store_id storeId,p.date_from dateFrom,p.date_to dateTo,p.published_at publishedAt,
 (SELECT json_group_array(shift_id ORDER BY shift_id) FROM schedule_publication_items WHERE publication_id=p.id) ids
 FROM schedule_publications p WHERE p.organization_id=? AND p.store_id=? AND p.sealed_at IS NOT NULL ORDER BY p.published_at DESC,p.id DESC`,
        )
        .bind(ctx.organizationId, ctx.storeId)
        .all<{ publishedAt: number; ids: string }>();
      c.header("ETag", tag);
      return c.json(
        page(
          rows.results.map(({ publishedAt, ids, ...row }) =>
            PublicationSchema.parse({
              ...row,
              publishedAt: new Date(publishedAt).toISOString(),
              changedShiftIds: JSON.parse(ids),
            }),
          ),
          tag,
          c.req.valid("query"),
        ),
      );
    },
  );
}
