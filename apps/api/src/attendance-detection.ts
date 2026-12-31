import type { D1Database } from "@cloudflare/workers-types";
import { v7 } from "uuid";
import { guardedWrite } from "@ordo/database";
import type { Actor } from "./access.js";
import { Ledger } from "./attendance-store.js";
import { ApiError } from "./errors.js";

// Internal candidate check only. No timer or public route until the grace policy is approved.
// The caller supplies one published revision and an explicitly authorized store actor.
export async function detectMissing(
  db: D1Database,
  actor: Actor,
  store: string,
  revision: string,
  graceMs?: number,
) {
  if (graceMs === undefined || !Number.isSafeInteger(graceMs) || graceMs < 0)
    throw new ApiError("POLICY_UNRESOLVED");
  const l = await Ledger.open(db, actor);
  await l.admin(store, true);
  const shift = await l
    .sql(
      `SELECT s.local_date day,r.employee_id employee,r.start_at start,r.end_at end FROM shifts s JOIN shift_revisions r ON r.id=s.published_revision_id WHERE s.organization_id=? AND s.store_id=? AND r.id=? AND r.kind='ASSIGNED'`,
      l.org,
      store,
      revision,
    )
    .first<{ day: string; employee: string; start: number; end: number }>();
  if (!shift || shift.end + graceMs > l.now) return null;
  const { employee, start, end } = shift;
  const related = await l
    .sql(
      `SELECT id,status,started_at,ended_at FROM work_sessions WHERE organization_id=? AND store_id=? AND employee_id=? AND status!='VOID' AND (shift_revision_id=? OR (started_at<? AND ended_at>?) OR (started_at>=? AND started_at<?) OR (ended_at>? AND ended_at<=?))`,
      l.org,
      store,
      employee,
      revision,
      end,
      start,
      start,
      end,
      start,
      end,
    )
    .all<{ id: string; status: string; started_at: number | null; ended_at: number | null }>();
  if (related.results.length > 1) return null;
  const s = related.results[0];
  if (s?.status === "COMPLETED" || s?.status === "OPEN") return null;
  const kind = !s ? "MISSING_BOTH" : s.started_at === null ? "MISSING_IN" : "MISSING_OUT";
  if (
    await l
      .sql(
        "SELECT 1 FROM attendance_exceptions WHERE organization_id=? AND store_id=? AND employee_id=? AND (shift_revision_id=? OR work_session_id=?)",
        l.org,
        store,
        employee,
        revision,
        s?.id ?? null,
      )
      .first()
  )
    return null;
  await l.unlocked(store, shift.day);
  const id = v7();
  l.add(
    "INSERT INTO attendance_exceptions(id,organization_id,employee_id,store_id,work_session_id,shift_revision_id,exception_type,status,detected_at) VALUES(?,?,?,?,?,?,?,'OPEN',?)",
    id,
    l.org,
    employee,
    store,
    s?.id ?? null,
    revision,
    kind,
    l.now,
  );
  await l.notify(store, employee, kind, id, "both");
  l.add(
    "INSERT INTO audit_logs(id,organization_id,actor_user_id,store_id,action,entity_type,entity_id,created_at) VALUES(?,?,?,?, 'detectMissing','exception',?,?)",
    v7(),
    l.org,
    actor.userId,
    store,
    id,
    l.now,
  );
  await guardedWrite(db, { organizationId: l.org, version: l.version }, l.writes);
  return id;
}
