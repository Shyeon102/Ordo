import { v7 } from "uuid";
import {
  SessionSchema,
  CorrectionSchema,
  ReviewContextSchema,
  type Correction,
  type CorrectionInput,
  type DirectCorrection,
  type CorrectionReview,
  type ExceptionResolution,
} from "@ordo/contracts/dto";
import { Ledger, iso, deny, invalid, sessionCols } from "./attendance-store.js";
import { ApiError } from "./errors.js";
import { localDate, shifts } from "./schedule-validation.js";

type Target = {
  employeeId: string;
  storeId: string;
  localDate: string;
  workSessionId?: string | null;
  exceptionId?: string | null;
};
async function target(l: Ledger, t: Target) {
  const { employeeId: employee, storeId: store, localDate: date } = t;
  const ex = t.exceptionId ? await l.exception(t.exceptionId, store) : null;
  if (ex && (ex.employeeId !== employee || (t.workSessionId && ex.workSessionId !== t.workSessionId))) deny();
  if (ex && ex.status !== "OPEN") throw new ApiError("INVALID_STATE");
  const id = t.workSessionId ?? ex?.workSessionId;
  const session = id ? await l.session(id, store) : null;
  if (session) {
    if (
      session.employeeId !== employee ||
      localDate(Date.parse((session.startedAt ?? session.endedAt)!)) !== date
    )
      deny();
    if (session.status === "VOID") throw new ApiError("INVALID_STATE");
  } else if (ex) {
    if (
      !(await l
        .sql(
          "SELECT 1 FROM shifts s JOIN shift_revisions r ON r.shift_id=s.id WHERE s.organization_id=? AND s.store_id=? AND r.id=? AND r.employee_id=? AND s.local_date=?",
          l.org,
          store,
          ex.shiftRevisionId,
          employee,
          date,
        )
        .first())
    )
      deny();
  } else {
    const assigned = await l
      .sql(
        "SELECT assigned_at,updated_at,status FROM employee_store_assignments WHERE organization_id=? AND store_id=? AND employee_id=?",
        l.org,
        store,
        employee,
      )
      .first<{ assigned_at: number; updated_at: number; status: string }>();
    if (
      !(
        assigned &&
        localDate(assigned.assigned_at) <= date &&
        (assigned.status === "ACTIVE" || localDate(assigned.updated_at) >= date)
      ) &&
      !(await l
        .sql(
          `SELECT 1 FROM shifts s JOIN shift_revisions r ON r.id=s.published_revision_id WHERE s.organization_id=? AND s.store_id=? AND s.local_date=? AND r.employee_id=? AND r.kind='ASSIGNED'`,
          l.org,
          store,
          date,
          employee,
        )
        .first())
    )
      deny();
  }
  return { session, ex };
}
function check(l: Ledger, date: string, start?: string | null, end?: string | null) {
  if (
    !start ||
    !end ||
    localDate(Date.parse(start)) !== date ||
    Date.parse(start) >= Date.parse(end) ||
    Date.parse(end) > l.now ||
    [start, end].some((v) => /\.\d{4,}Z$/.test(v))
  )
    invalid();
  return [Date.parse(start), Date.parse(end)] as const;
}
export async function requestCorrection(l: Ledger, input: CorrectionInput) {
  const { storeId: store, localDate: date, requestedStartAt: start, requestedEndAt: end } = input;
  if (!input.reason.trim() || start === null || end === null || (!start && !end))
    throw new ApiError("VALIDATION_FAILED");
  const { session } = await target(l, { ...input, employeeId: l.employee });
  const [, until] = check(l, date, start ?? session?.startedAt, end ?? session?.endedAt);
  await l.unlocked(store, date, localDate(until));
  const id = v7(),
    data = CorrectionSchema.parse({
      ...input,
      id,
      employeeId: l.employee,
      exceptionId: input.exceptionId ?? null,
      workSessionId: session?.id ?? null,
      requestedStartAt: start ?? null,
      requestedEndAt: end ?? null,
      status: "PENDING",
      reviewNote: null,
      createdAt: iso(l.now),
    });
  l.add(
    `INSERT INTO correction_requests(id,organization_id,employee_id,store_id,exception_id,work_session_id,local_date,requested_start_at,requested_end_at,reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    l.org,
    l.employee,
    store,
    data.exceptionId,
    data.workSessionId,
    date,
    start ? Date.parse(start) : null,
    end ? Date.parse(end) : null,
    data.reason,
    l.now,
    l.now,
  );
  await l.notify(store, l.employee, "CORRECTION_REQUESTED", id, "admin");
  return { id, data };
}
export async function context(l: Ledger, request: Correction) {
  const { storeId, localDate: date, employeeId } = request;
  const session = request.workSessionId ? await l.session(request.workSessionId, storeId) : null;
  const scheduledShifts = (
    await shifts(l.db, l.org, {
      storeId,
      employeeId,
      publicOnly: true,
      range: { dateFrom: date, dateTo: date },
    })
  ).flatMap((s) => {
    if (!s.published || s.published.employeeId !== employeeId || s.published.kind !== "ASSIGNED") return [];
    const { employeeName, color, startAt, endAt } = s.published;
    return [{ id: s.id, storeId, employeeId, employeeName, color, startAt, endAt }];
  });
  const peers = await l
    .sql(
      `SELECT u.display_name employeeName,w.started_at startedAt,w.ended_at endedAt FROM work_sessions w JOIN employee_profiles e ON e.id=w.employee_id JOIN users u ON u.id=e.user_id WHERE w.organization_id=? AND w.store_id=? AND w.employee_id<>? AND w.status!='VOID' AND coalesce(w.started_at,w.ended_at) BETWEEN ? AND ?`,
      l.org,
      storeId,
      employeeId,
      Date.parse(date) - 86400000,
      Date.parse(date) + 86400000,
    )
    .all<{ employeeName: string; startedAt: number | null; endedAt: number | null }>();
  const peerSessions = peers.results
    .filter((p) => localDate((p.startedAt ?? p.endedAt)!) === date)
    .map((p) => ({
      ...p,
      startedAt: p.startedAt === null ? null : iso(p.startedAt),
      endedAt: p.endedAt === null ? null : iso(p.endedAt),
    }));
  return ReviewContextSchema.parse({
    request,
    session,
    scheduledShifts,
    peerSessions,
    rawEvents: session ? await l.events(session) : [],
  });
}
function nonSelf(l: Ledger, employee: string) {
  if (l.me.employeeId === employee) throw new ApiError("FORBIDDEN");
}
function resolve(l: Ledger, id: string, resolution: string) {
  l.change(
    "UPDATE attendance_exceptions SET status='RESOLVED',resolution=?,resolved_at=?,resolved_by=? WHERE id=? AND status='OPEN'",
    resolution,
    l.now,
    l.actor.userId,
    id,
  );
}
export async function adjust(l: Ledger, store: string, input: DirectCorrection, requestId?: string) {
  const { employeeId: employee, localDate: date, reason } = input;
  nonSelf(l, employee);
  if (!reason.trim() || (!requestId && !input.workSessionId && !input.exceptionId))
    throw new ApiError("VALIDATION_FAILED");
  const { session: s, ex } = await target(l, { ...input, storeId: store });
  const [start, end] = check(l, date, input.startAt, input.endAt);
  const id = s?.id ?? v7();
  if (
    await l
      .sql(
        "SELECT 1 FROM work_sessions WHERE organization_id=? AND employee_id=? AND id<>? AND status IN ('OPEN','COMPLETED') AND started_at<? AND (ended_at IS NULL OR ended_at>?)",
        l.org,
        employee,
        id,
        end,
        start,
      )
      .first()
  )
    throw new ApiError("CONFLICT");
  if (s) {
    await l.unlocked(store, date, s.endedAt ? localDate(Date.parse(s.endedAt)) : date);
    l.change(
      "UPDATE work_sessions SET started_at=?,ended_at=?,status='COMPLETED',revision=revision+1,updated_at=? WHERE id=? AND revision=?",
      start,
      end,
      l.now,
      id,
      s.revision,
    );
  } else
    l.add(
      "INSERT INTO work_sessions(id,organization_id,employee_id,store_id,shift_revision_id,started_at,ended_at,status,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'COMPLETED',1,?,?)",
      id,
      l.org,
      employee,
      store,
      ex?.shiftRevisionId ?? null,
      start,
      end,
      l.now,
      l.now,
    );
  await l.periods(store, id, start, end);
  l.add(
    "INSERT INTO attendance_corrections VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    v7(),
    l.org,
    id,
    requestId ?? null,
    s?.startedAt ? Date.parse(s.startedAt) : null,
    s?.endedAt ? Date.parse(s.endedAt) : null,
    start,
    end,
    reason,
    l.actor.userId,
    l.now,
  );
  if (ex) resolve(l, ex.id, "CORRECTED");
  if (!requestId) await l.notify(store, employee, "ATTENDANCE_CORRECTED", id, "employee");
  return {
    id,
    data: SessionSchema.parse({
      id,
      employeeId: employee,
      storeId: store,
      shiftRevisionId: s?.shiftRevisionId ?? ex?.shiftRevisionId ?? null,
      startedAt: iso(start),
      endedAt: iso(end),
      status: "COMPLETED",
      revision: (s?.revision ?? 0) + 1,
      clockInEventId: s?.clockInEventId ?? null,
      clockOutEventId: s?.clockOutEventId ?? null,
    }),
  };
}
export async function decide(l: Ledger, q: Correction, review?: CorrectionReview) {
  if (q.status !== "PENDING") throw new ApiError("REQUEST_ALREADY_REVIEWED");
  const { id, storeId: store, employeeId: employee } = q;
  const status = review?.decision ?? "CANCELLED";
  let session = q.workSessionId;
  if (review) {
    nonSelf(l, employee);
    if (
      !review.reason.trim() ||
      (status !== "APPROVED_WITH_CHANGES" && (review.startAt !== undefined || review.endAt !== undefined))
    )
      throw new ApiError("VALIDATION_FAILED");
    if (status !== "REJECTED") {
      const old = session ? await l.session(session, store) : null;
      const startAt = status === "APPROVED" ? (q.requestedStartAt ?? old?.startedAt) : review.startAt;
      const endAt = status === "APPROVED" ? (q.requestedEndAt ?? old?.endedAt) : review.endAt;
      if (!startAt || !endAt) invalid();
      session = (
        await adjust(
          l,
          store,
          {
            employeeId: employee,
            localDate: q.localDate,
            workSessionId: session,
            exceptionId: q.exceptionId,
            startAt,
            endAt,
            reason: review.reason,
          },
          id,
        )
      ).id;
    }
    await l.notify(store, employee, "CORRECTION_REVIEWED", id, "employee");
  }
  l.change(
    "UPDATE correction_requests SET work_session_id=?,status=?,reviewed_by=?,reviewed_at=?,review_note=?,updated_at=? WHERE id=? AND status='PENDING'",
    session,
    status,
    review ? l.actor.userId : null,
    review ? l.now : null,
    review?.reason ?? null,
    l.now,
    id,
  );
  return {
    id,
    data: CorrectionSchema.parse({
      ...q,
      status,
      workSessionId: session,
      reviewNote: review?.reason ?? null,
    }),
  };
}
export async function resolveOnly(l: Ledger, store: string, id: string, input: ExceptionResolution) {
  const ex = await l.exception(id, store);
  nonSelf(l, ex.employeeId);
  if (!input.reason.trim() || ex.status !== "OPEN" || (input.resolution === "ABSENT" && ex.workSessionId))
    throw new ApiError("INVALID_STATE");
  const s = ex.workSessionId ? await l.session(ex.workSessionId, store) : null;
  const date = s
    ? localDate(Date.parse((s.startedAt ?? s.endedAt)!))
    : await l
        .sql(
          "SELECT local_date FROM shifts s JOIN shift_revisions r ON r.shift_id=s.id WHERE r.id=? AND r.employee_id=? AND s.store_id=?",
          ex.shiftRevisionId,
          ex.employeeId,
          store,
        )
        .first<string>("local_date");
  if (!date) deny();
  await l.unlocked(store, date, s?.endedAt ? localDate(Date.parse(s.endedAt)) : date);
  resolve(l, id, input.resolution);
  l.add(
    "INSERT INTO audit_logs(id,organization_id,actor_user_id,store_id,action,entity_type,entity_id,after_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
    v7(),
    l.org,
    l.actor.userId,
    store,
    "resolutionReason",
    "exception",
    id,
    JSON.stringify(input),
    l.now,
  );
  await l.notify(store, ex.employeeId, "EXCEPTION_RESOLVED", id, "employee");
  return { id, data: { ...ex, status: "RESOLVED", resolution: input.resolution } };
}
