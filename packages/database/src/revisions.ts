import { requireChange } from './write.js';

/** Append inside guardedWrite after validating actor, membership, availability
 * and the resulting schedule against the same organization version.
 * The publication row must be new and created earlier in that batch. */
export function publishDrafts(
  db: D1Database,
  organizationId: string,
  publicationId: string,
  drafts: readonly { shiftId: string; revisionId: string }[],
  now: number,
) {
  if (!drafts.length) throw new Error('Empty publication');
  const statements = drafts.flatMap(({ shiftId, revisionId }) => [
    db
      .prepare(
        `INSERT INTO schedule_publication_items
      SELECT organization_id,?,id,draft_revision_id FROM shifts
      WHERE organization_id=? AND id=? AND draft_revision_id=?`,
      )
      .bind(publicationId, organizationId, shiftId, revisionId),
    requireChange(db),
  ]);
  // Clear all old pointers first so valid swaps cannot conflict mid-batch.
  const scope = `WHERE organization_id=? AND id IN
    (SELECT shift_id FROM schedule_publication_items WHERE publication_id=?)`;
  return [
    ...statements,
    db
      .prepare('UPDATE shifts SET published_revision_id=NULL ' + scope)
      .bind(organizationId, publicationId),
    db
      .prepare(
        'UPDATE shifts SET published_revision_id=draft_revision_id,draft_revision_id=NULL,updated_at=? ' +
          scope,
      )
      .bind(now, organizationId, publicationId),
    db
      .prepare(
        `UPDATE schedule_publications SET sealed_at=? WHERE organization_id=? AND id=?
      AND sealed_at IS NULL AND (SELECT count(*) FROM schedule_publication_items WHERE publication_id=?)=?`,
      )
      .bind(now, organizationId, publicationId, publicationId, drafts.length),
    requireChange(db),
  ];
}

/** Compare both directions. Allocations are explicit inputs, never inferred
 * from month boundaries. Only completed sessions require calculation lineage. */
export function assertClosingTotals(db: D1Database, organizationId: string, revisionId: string) {
  return db
    .prepare(
      `INSERT INTO transaction_assertions
    WITH revision AS (
      SELECT r.id,r.monthly_closing_id FROM monthly_closing_revisions r
      JOIN monthly_closings c ON c.id=r.monthly_closing_id
      WHERE r.organization_id=? AND r.id=? AND r.sealed_at IS NULL AND c.status='OPEN'
    ), linked AS (
      SELECT w.* FROM revision r JOIN work_session_periods p USING(monthly_closing_id)
      JOIN work_sessions w ON w.id=p.work_session_id WHERE w.status='COMPLETED'
    ), items AS (
      SELECT c.work_session_id,c.session_revision,i.gross_seconds,i.deduction_seconds,i.net_seconds
      FROM monthly_closing_calculation_items i JOIN revision r ON r.id=i.closing_revision_id
      JOIN working_time_calculations c ON c.id=i.calculation_id
    ), totals AS (
      SELECT w.employee_id,sum(i.gross_seconds),sum(i.deduction_seconds),sum(i.net_seconds)
      FROM linked w JOIN items i ON i.work_session_id=w.id GROUP BY w.employee_id
    ), snapshots AS (
      SELECT employee_id,gross_seconds,deduction_seconds,net_seconds
      FROM monthly_closing_snapshots WHERE closing_revision_id IN (SELECT id FROM revision)
    )
    SELECT ?, EXISTS(SELECT 1 FROM revision)
      AND NOT EXISTS (SELECT 1 FROM linked w WHERE
        (SELECT count(*) FROM items i WHERE i.work_session_id=w.id AND i.session_revision=w.revision)<>1)
      AND (SELECT count(*) FROM items)=(SELECT count(*) FROM linked)
      AND NOT EXISTS (SELECT * FROM totals EXCEPT SELECT * FROM snapshots)
      AND NOT EXISTS (SELECT * FROM snapshots EXCEPT SELECT * FROM totals)`,
    )
    .bind(organizationId, revisionId, crypto.randomUUID());
}

/** The server supplies the authenticated principal. Require live authorization
 * for every contributing store in the same read as the frozen report rows. */
export function currentReport(db: D1Database, authUserId: string, reportId: string) {
  return db
    .prepare(
      `WITH principal AS (
      SELECT u.organization_id,u.is_super_admin,p.id AS admin_id,p.all_stores
      FROM user a JOIN users u ON u.auth_user_id=a.id
      JOIN organizations o ON o.id=u.organization_id
      LEFT JOIN admin_profiles p ON p.user_id=u.id AND p.status='ACTIVE'
      LEFT JOIN template_permissions t ON t.template_id=p.permission_template_id AND t.permission_key='report.read'
      LEFT JOIN admin_permission_overrides x ON x.admin_id=p.id AND x.permission_key='report.read'
      WHERE a.id=? AND a.banned=0 AND u.status='ACTIVE' AND o.status='ACTIVE'
        AND (u.is_super_admin=1 OR COALESCE(x.effect='ALLOW',t.permission_key IS NOT NULL))
    )
    SELECT s.* FROM monthly_report_snapshots s
    JOIN monthly_report_revisions r ON r.id=s.report_revision_id
    JOIN principal p ON p.organization_id=r.organization_id
    WHERE r.id=? AND r.sealed_at IS NOT NULL
      AND EXISTS (SELECT 1 FROM monthly_report_sources WHERE report_revision_id=r.id)
      AND NOT EXISTS (
        SELECT 1 FROM monthly_report_sources src WHERE src.report_revision_id=r.id AND (
          NOT EXISTS (SELECT 1 FROM monthly_closings c JOIN stores st ON st.id=c.store_id
            JOIN monthly_closing_revisions cr ON cr.id=c.current_revision_id
            WHERE c.current_revision_id=src.closing_revision_id AND c.status='APPROVED'
            AND cr.returned_at IS NULL AND st.status='ACTIVE' AND st.id=src.store_id)
          OR (p.is_super_admin=0 AND p.all_stores=0 AND NOT EXISTS (
            SELECT 1 FROM admin_store_assignments m WHERE m.admin_id=p.admin_id AND m.store_id=src.store_id
          ))
        )
      )`,
    )
    .bind(authUserId, reportId)
    .all();
}
