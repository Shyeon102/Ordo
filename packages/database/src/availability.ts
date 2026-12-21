/** One Europe/Paris calendar-day segment, expressed in local minutes.
 * The caller resolves instants, DST and overnight segments before this read. */
export async function availabilityCoverage(
  db: D1Database,
  organizationId: string,
  employeeId: string,
  date: string,
  start: number,
  end: number,
) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > 1440 ||
    end <= start
  )
    throw new RangeError('Invalid local date or minute range');
  const { results } = await db
    .prepare(
      `WITH override AS (
    SELECT id,availability_type FROM availability_overrides
    WHERE organization_id=?1 AND employee_id=?2 AND local_date=?3
  ), windows AS (
    SELECT p.availability_type,w.start_minute,w.end_minute FROM override p
    LEFT JOIN availability_override_windows w ON w.availability_id=p.id
    UNION ALL
    SELECT r.availability_type,w.start_minute,w.end_minute FROM recurring_availabilities r
    LEFT JOIN recurring_availability_windows w ON w.availability_id=r.id
    WHERE r.organization_id=?1 AND r.employee_id=?2 AND r.day_of_week=?4
      AND r.effective_from<=?3 AND (r.effective_until IS NULL OR ?3<r.effective_until)
      AND NOT EXISTS (SELECT 1 FROM override)
  ) SELECT * FROM windows ORDER BY start_minute`,
    )
    .bind(organizationId, employeeId, date, new Date(date).getUTCDay() || 7)
    .all<{ availability_type: string; start_minute: number | null; end_minute: number | null }>();
  if (!results.length) return 'UNSET';
  if (results[0].availability_type === 'UNAVAILABLE') return 'BLOCKED';
  if (results[0].availability_type === 'AVAILABLE')
    return results[0].start_minute === null ? 'COVERED' : 'INVALID';
  let cursor = start;
  for (const w of results) {
    if (w.start_minute === null || w.end_minute === null) return 'INVALID';
    if (w.start_minute > cursor) break;
    cursor = Math.max(cursor, w.end_minute);
    if (cursor >= end) return 'COVERED';
  }
  return 'BLOCKED';
}
