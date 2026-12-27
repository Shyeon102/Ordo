import type { D1Database } from "@cloudflare/workers-types";
import {
  type PublicationRange,
  type Shift,
  type ShiftRevision,
  ShiftRevisionSchema,
} from "@ordo/contracts/dto";
import { covered, effective, load, localSegments } from "./availability.js";
import { ApiError } from "./errors.js";

export type Target = { organizationId: string; storeId: string };
export function localDate(at: number) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(at);
}
export function interval(startAt: string, endAt: string) {
  const start = Date.parse(startAt),
    end = Date.parse(endAt);
  // D1 stores integer milliseconds. Do not silently shorten a shift.
  if (
    !(end > start) ||
    [startAt, endAt].some((s) => /\.\d{3}\d*[1-9]\d*Z$/.test(s)) ||
    end - start > 31 * 86400000
  )
    throw new ApiError("INVALID_INTERVAL");
  return { start, end };
}
type Row = Omit<ShiftRevision, "startAt" | "endAt"> & {
  startAt: number;
  endAt: number;
  shiftId: string;
  localDate: string;
  draftId: string | null;
  publishedId: string | null;
};
export async function shifts(
  db: D1Database,
  org: string,
  filter: {
    storeId?: string;
    employeeId?: string;
    shiftId?: string;
    range?: PublicationRange;
    publicOnly?: boolean;
  },
) {
  const where = ["s.organization_id=?"];
  const args: string[] = [org];
  if (filter.storeId) {
    where.push("s.store_id=?");
    args.push(filter.storeId);
  }
  if (filter.employeeId) {
    where.push("r.employee_id=?");
    args.push(filter.employeeId);
  }
  if (filter.shiftId) {
    where.push("s.id=?");
    args.push(filter.shiftId);
  }
  if (filter.range) {
    where.push("s.local_date BETWEEN ? AND ?");
    args.push(filter.range.dateFrom, filter.range.dateTo);
  }
  if (filter.publicOnly) where.push("r.id=s.published_revision_id AND r.kind='ASSIGNED'");
  const rows = await db
    .prepare(
      `SELECT s.id shiftId,s.store_id storeId,s.local_date localDate,s.draft_revision_id draftId,s.published_revision_id publishedId,
 r.id,r.employee_id employeeId,u.display_name employeeName,e.color,r.start_at startAt,r.end_at endAt,r.kind,r.shift_template_id shiftTemplateId,r.note
 FROM shifts s JOIN shift_revisions r ON r.shift_id=s.id AND r.id IN(s.draft_revision_id,s.published_revision_id)
 JOIN employee_profiles e ON e.id=r.employee_id JOIN users u ON u.id=e.user_id
 WHERE ${where.join(" AND ")} ORDER BY s.local_date,s.id`,
    )
    .bind(...args)
    .all<Row & { storeId: string }>();
  const map = new Map<string, Shift>();
  for (const {
    shiftId,
    storeId,
    localDate,
    draftId,
    publishedId,
    startAt,
    endAt,
    ...fields
  } of rows.results) {
    const shift: Shift = map.get(shiftId) ?? {
      id: shiftId,
      storeId,
      localDate,
      draft: null,
      published: null,
    };
    const revision = ShiftRevisionSchema.parse({
      ...fields,
      startAt: new Date(startAt).toISOString(),
      endAt: new Date(endAt).toISOString(),
    });
    if (fields.id === draftId) shift.draft = revision;
    if (fields.id === publishedId) shift.published = revision;
    map.set(shiftId, shift);
  }
  return [...map.values()];
}

export async function assignee(db: D1Database, target: Target, employeeId: string) {
  const row = await db
    .prepare(
      `SELECT u.display_name employeeName,e.color,u.status,e.employment_status employment,m.status membership
 FROM employee_profiles e JOIN users u ON e.user_id=u.id LEFT JOIN employee_store_assignments m ON m.employee_id=e.id AND m.store_id=?
 WHERE e.organization_id=? AND e.id=?`,
    )
    .bind(target.storeId, target.organizationId, employeeId)
    .first<{
      employeeName: string;
      color: string;
      status: string;
      employment: string;
      membership: string | null;
    }>();
  if (!row || row.membership !== "ACTIVE") throw new ApiError("MEMBERSHIP_CONFLICT");
  if (row.employment !== "ACTIVE" || !["ACTIVE", "INVITED"].includes(row.status))
    throw new ApiError("EMPLOYEE_INACTIVE");
  return { employeeName: row.employeeName, color: row.color };
}

// Project every selected draft over its published revision. Outside the
// selection compare against the working roster AND the current live roster
// for publication. Only return the fact of an overlap across stores.
export async function validateResult(db: D1Database, target: Target, selected: Shift[], publishing: boolean) {
  const active = selected.flatMap((s) => {
    const r = s.draft ?? s.published;
    if (!r || r.kind === "CANCELLED") return [];
    const { start, end } = interval(r.startAt, r.endAt);
    if (localDate(start) !== s.localDate) throw new ApiError("INVALID_LOCAL_TIME");
    return [{ id: s.id, employee: r.employeeId, start, end }];
  });
  await validateAssignments(
    db,
    target,
    active,
    selected.map((s) => s.id),
    publishing,
  );
}
export async function validateAssignments(
  db: D1Database,
  target: Target,
  active: { employee: string; start: number; end: number }[],
  excluded: string[],
  publishing: boolean,
) {
  const groups = new Map<string, typeof active>();
  for (const row of active) {
    const group = groups.get(row.employee) ?? [];
    group.push(row);
    groups.set(row.employee, group);
  }
  for (const [employee, group] of groups) {
    group.sort((a, b) => a.start - b.start);
    if (group.some((r, i) => i > 0 && group[i - 1]!.end > r.start)) throw new ApiError("SHIFT_OVERLAP");
    await assignee(db, target, employee);
    const plan = await load(db, target.organizationId, employee, {
      dateFrom: localDate(group[0]!.start),
      dateTo: localDate(group.at(-1)!.end - 1),
    });
    for (const row of group)
      for (const part of localSegments(row.start, row.end)) {
        const day = effective(plan, part.date).availability;
        if (!day) throw new ApiError("AVAILABILITY_UNSET");
        if (!covered(day, part.start, part.end)) throw new ApiError("AVAILABILITY_CONFLICT");
      }
  }
  if (!active.length) return;
  const overlap = await db
    .prepare(
      `WITH candidates AS (SELECT value->>'employee' employee,value->>'start' start_at,value->>'end' end_at FROM json_each(?))
 SELECT 1 FROM candidates c JOIN shift_revisions r ON r.employee_id=c.employee AND r.start_at<c.end_at AND c.start_at<r.end_at
 JOIN shifts s ON s.id=r.shift_id WHERE s.organization_id=? AND r.kind='ASSIGNED' AND s.id NOT IN (SELECT value FROM json_each(?))
 AND (r.id=coalesce(s.draft_revision_id,s.published_revision_id) OR (?=1 AND r.id=s.published_revision_id)) LIMIT 1`,
    )
    .bind(JSON.stringify(active), target.organizationId, JSON.stringify(excluded), Number(publishing))
    .first();
  if (overlap) throw new ApiError("SHIFT_OVERLAP");
}
export async function publicationPlan(db: D1Database, target: Target, range: PublicationRange) {
  const selected = await shifts(db, target.organizationId, { storeId: target.storeId, range });
  const drafts = selected.filter((s) => s.draft);
  if (!drafts.length) throw new ApiError("NO_DRAFT_CHANGES");
  for (const shift of drafts) {
    if ([shift.draft, shift.published].some((r) => r && Date.parse(r.startAt) <= Date.now()))
      throw new ApiError("INVALID_STATE");
  }
  await validateResult(db, target, selected, true);
  return drafts;
}
