import { z } from "zod";
import type { Context } from "hono";
import { idSchema, paginationQuerySchema } from "@ordo/contracts";
import {
  ClockInSchema,
  ClockOutSchema,
  NetworkStatusSchema,
  AttendanceStatusSchema,
  SessionSchema,
  SessionDetailSchema,
  ExceptionSchema,
  CorrectionSchema,
  CorrectionInputSchema,
  CorrectionReviewSchema,
  DirectCorrectionSchema,
  ExceptionResolutionSchema,
} from "@ordo/contracts/dto";
import type { createApi } from "./index.js";
import type { requireAccess } from "./access.js";
import type { IdentityConfig } from "./identity.js";
import { ApiError } from "./errors.js";
import { validate } from "./validate.js";
import { page } from "./schedule.js";
import { dates } from "./availability.js";
import { localDate } from "./schedule-validation.js";
import { Ledger, iso, sessionCols, exceptionCols, correctionCols } from "./attendance-store.js";
import { network, punch } from "./punch.js";
import { requestCorrection, context, decide, adjust, resolveOnly } from "./corrections.js";

const me = "/api/v1/me",
  admin = "/api/v1/stores/:storeId",
  clock = me + "/attendance",
  mine = me + "/correction-requests",
  queue = admin + "/correction-requests";
const store = z.strictObject({ storeId: idSchema }),
  session = store.extend({ sessionId: idSchema }),
  exception = store.extend({ exceptionId: idSchema }),
  request = z.strictObject({ requestId: idSchema }),
  review = store.extend(request.shape);
const range = { dateFrom: z.iso.date(), dateTo: z.iso.date() };
const sessions = paginationQuerySchema.extend(range);
const adminSessions = sessions.extend({
  employeeId: idSchema.optional(),
  status: SessionSchema.shape.status.optional(),
});
const exceptions = paginationQuerySchema.extend({ status: ExceptionSchema.shape.status.optional() });
const adminExceptions = exceptions.extend({
  dateFrom: z.iso.date().optional(),
  dateTo: z.iso.date().optional(),
});
const requests = paginationQuerySchema.extend({ status: CorrectionSchema.shape.status.optional() });
type Search = z.infer<typeof paginationQuerySchema> & {
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  employeeId?: string;
};
async function collection(
  c: Context,
  l: Ledger,
  kind: "sessions" | "exceptions" | "requests",
  q: Search,
  storeId?: string,
) {
  if (storeId) await l.admin(storeId);
  const { cursor, limit, ...filters } = q;
  if (q.dateFrom && q.dateTo) dates({ dateFrom: q.dateFrom, dateTo: q.dateTo });
  const tag = await l.tag(kind, [storeId ?? null, filters]);
  c.header("ETag", tag);
  const args: (string | number)[] = [l.org, storeId ?? l.employee];
  let scope = " WHERE organization_id=? AND " + (storeId ? "store_id" : "employee_id") + "=?";
  if (q.status) {
    scope += " AND status=?";
    args.push(q.status);
  }
  if (q.employeeId) {
    scope += " AND employee_id=?";
    args.push(q.employeeId);
  }
  // Narrow the D1 read first, then test exact Paris dates across DST changes.
  const column = kind === "sessions" ? "coalesce(started_at,ended_at)" : "detected_at";
  if (q.dateFrom) {
    scope += " AND " + column + ">=?";
    args.push(Date.parse(q.dateFrom) - 86400000);
  }
  if (q.dateTo) {
    scope += " AND " + column + "<?";
    args.push(Date.parse(q.dateTo) + 86400000);
  }
  const within = (time: string) => {
    const d = localDate(Date.parse(time));
    return (!q.dateFrom || q.dateFrom <= d) && (!q.dateTo || q.dateTo >= d);
  };
  if (kind === "sessions") {
    const rows = await l.list(
      SessionSchema,
      "SELECT " +
        sessionCols +
        " FROM work_sessions" +
        scope +
        " ORDER BY coalesce(started_at,ended_at) DESC,id",
      ...args,
    );
    return c.json(
      page(
        rows.filter((s) => within((s.startedAt ?? s.endedAt)!)),
        tag,
        q,
      ),
    );
  }
  if (kind === "exceptions") {
    const rows = await l.list(
      ExceptionSchema,
      "SELECT " + exceptionCols + " FROM attendance_exceptions" + scope + " ORDER BY detected_at DESC,id",
      ...args,
    );
    return c.json(
      page(
        rows.filter((e) => within(e.detectedAt)),
        tag,
        q,
      ),
    );
  }
  const rows = await l.list(
    CorrectionSchema,
    "SELECT " + correctionCols + " FROM correction_requests" + scope + " ORDER BY created_at DESC,id",
    ...args,
  );
  return c.json(page(rows, tag, q));
}
async function respond(c: Context, promise: ReturnType<Ledger["save"]>) {
  const result = await promise;
  if (result.etag) c.header("ETag", result.etag);
  return c.json(result.body, result.status);
}
export function registerAttendance(
  app: ReturnType<typeof createApi>,
  access: ReturnType<typeof requireAccess>,
  config: IdentityConfig,
) {
  const { db } = config;
  app.get(clock + "/status", access, async (c) => {
    const l = await Ledger.open(db, c.var.actor);
    return c.json({
      data: AttendanceStatusSchema.parse({ openSession: await l.current(), serverTime: iso(l.now) }),
    });
  });
  app.get(clock + "/network", access, validate("query", store), async (c) => {
    const l = await Ledger.open(db, c.var.actor),
      { storeId } = c.req.valid("query");
    void l.employee;
    const { reason } = await network(l, storeId, config.clientIp?.(c.req.raw));
    return c.json({
      data: NetworkStatusSchema.parse({
        allowed: reason === "MATCH",
        storeId,
        reason,
        serverTime: iso(l.now),
      }),
    });
  });
  for (const [path, schema, op] of [
    ["clock-in", ClockInSchema, "clockIn"],
    ["clock-out", ClockOutSchema, "clockOut"],
  ] as const) {
    app.post(clock + "/" + path, access, validate("json", schema), async (c) => {
      const l = await Ledger.open(db, c.var.actor),
        input = c.req.valid("json");
      void l.employee;
      const match = await network(l, input.storeId, config.clientIp?.(c.req.raw));
      if (!match.id)
        throw new ApiError(match.reason === "AMBIGUOUS" ? "NETWORK_AMBIGUOUS" : "NETWORK_NOT_ALLOWED");
      return respond(
        c,
        l.save(
          c.req.raw,
          op,
          input.storeId,
          input,
          "punch",
          l.employee,
          () => punch(l, input, match.id),
          true,
        ),
      );
    });
  }
  app.get(me + "/work-sessions", access, validate("query", sessions), async (c) =>
    collection(c, await Ledger.open(db, c.var.actor), "sessions", c.req.valid("query")),
  );
  app.get(me + "/attendance-exceptions", access, validate("query", exceptions), async (c) =>
    collection(c, await Ledger.open(db, c.var.actor), "exceptions", c.req.valid("query")),
  );
  app.get(mine, access, validate("query", paginationQuerySchema), async (c) =>
    collection(c, await Ledger.open(db, c.var.actor), "requests", c.req.valid("query")),
  );
  app.get(
    admin + "/work-sessions",
    access,
    validate("param", store),
    validate("query", adminSessions),
    async (c) =>
      collection(
        c,
        await Ledger.open(db, c.var.actor),
        "sessions",
        c.req.valid("query"),
        c.req.valid("param").storeId,
      ),
  );
  app.get(
    admin + "/attendance-exceptions",
    access,
    validate("param", store),
    validate("query", adminExceptions),
    async (c) =>
      collection(
        c,
        await Ledger.open(db, c.var.actor),
        "exceptions",
        c.req.valid("query"),
        c.req.valid("param").storeId,
      ),
  );
  app.get(queue, access, validate("param", store), validate("query", requests), async (c) =>
    collection(
      c,
      await Ledger.open(db, c.var.actor),
      "requests",
      c.req.valid("query"),
      c.req.valid("param").storeId,
    ),
  );
  app.get(admin + "/work-sessions/:sessionId", access, validate("param", session), async (c) => {
    const l = await Ledger.open(db, c.var.actor),
      { storeId, sessionId } = c.req.valid("param");
    await l.admin(storeId);
    const s = await l.session(sessionId, storeId);
    c.header("ETag", await l.tag("session", [storeId, sessionId]));
    return c.json({ data: SessionDetailSchema.parse({ ...s, rawEvents: await l.events(s) }) });
  });
  app.get(admin + "/attendance-exceptions/:exceptionId", access, validate("param", exception), async (c) => {
    const l = await Ledger.open(db, c.var.actor),
      { storeId, exceptionId } = c.req.valid("param");
    await l.admin(storeId);
    c.header("ETag", await l.tag("exception", [storeId, exceptionId]));
    return c.json({ data: await l.exception(exceptionId, storeId) });
  });
  app.get(mine + "/:requestId", access, validate("param", request), async (c) => {
    const l = await Ledger.open(db, c.var.actor),
      q = await l.correction(c.req.valid("param").requestId);
    c.header("ETag", await l.tag("myCorrection", [q.storeId, q.id]));
    return c.json({ data: q });
  });
  app.get(queue + "/:requestId", access, validate("param", review), async (c) => {
    const l = await Ledger.open(db, c.var.actor),
      { storeId, requestId } = c.req.valid("param");
    await l.admin(storeId, true);
    c.header("ETag", await l.tag("review", [storeId, requestId]));
    return c.json({ data: await context(l, await l.correction(requestId, storeId)) });
  });
  app.post(mine, access, validate("json", CorrectionInputSchema), async (c) => {
    const l = await Ledger.open(db, c.var.actor),
      input = c.req.valid("json");
    return respond(
      c,
      l.save(
        c.req.raw,
        "requestCorrection",
        input.storeId,
        input,
        "correction",
        l.employee,
        () => requestCorrection(l, input),
        true,
      ),
    );
  });
  app.post(mine + "/:requestId/cancel", access, validate("param", request), async (c) => {
    const l = await Ledger.open(db, c.var.actor),
      q = await l.correction(c.req.valid("param").requestId);
    return respond(
      c,
      l.save(c.req.raw, "cancelCorrection", q.storeId, {}, "myCorrection", q.id, () => decide(l, q)),
    );
  });
  app.post(
    queue + "/:requestId/review",
    access,
    validate("param", review),
    validate("json", CorrectionReviewSchema),
    async (c) => {
      const l = await Ledger.open(db, c.var.actor),
        { storeId, requestId } = c.req.valid("param"),
        input = c.req.valid("json");
      await l.admin(storeId, true);
      const q = await l.correction(requestId, storeId);
      return respond(
        c,
        l.save(c.req.raw, "reviewCorrection", storeId, input, "review", requestId, () => decide(l, q, input)),
      );
    },
  );
  app.post(
    admin + "/attendance-corrections",
    access,
    validate("param", store),
    validate("json", DirectCorrectionSchema),
    async (c) => {
      const l = await Ledger.open(db, c.var.actor),
        { storeId } = c.req.valid("param"),
        input = c.req.valid("json");
      await l.admin(storeId, true);
      return respond(
        c,
        l.save(
          c.req.raw,
          "directCorrection",
          storeId,
          input,
          input.workSessionId ? "session" : "exception",
          input.workSessionId ?? input.exceptionId ?? "",
          () => adjust(l, storeId, input),
        ),
      );
    },
  );
  app.post(
    admin + "/attendance-exceptions/:exceptionId/resolve",
    access,
    validate("param", exception),
    validate("json", ExceptionResolutionSchema),
    async (c) => {
      const l = await Ledger.open(db, c.var.actor),
        { storeId, exceptionId } = c.req.valid("param"),
        input = c.req.valid("json");
      await l.admin(storeId, true);
      return respond(
        c,
        l.save(c.req.raw, "resolveException", storeId, input, "exception", exceptionId, () =>
          resolveOnly(l, storeId, exceptionId, input),
        ),
      );
    },
  );
}
