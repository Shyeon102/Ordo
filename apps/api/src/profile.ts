import type { D1Database } from "@cloudflare/workers-types";
import { MeSchema, type Me } from "@ordo/contracts/dto";
import type { Actor } from "./access.js";
import { ApiError } from "./errors.js";
export async function identity(db: D1Database, { userId, organizationId }: Actor): Promise<Me> {
  const [accounts, grants, stores] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT u.display_name AS displayName,u.preferred_language AS preferredLanguage,
      u.is_super_admin AS owner,a.id AS adminId,a.all_stores AS allStores,
      e.id AS employeeId,n.push_enabled AS pushEnabled
      FROM users u JOIN organizations o ON o.id=u.organization_id AND o.status='ACTIVE'
      JOIN user b ON b.id=u.auth_user_id AND b.banned=0
      LEFT JOIN admin_profiles a ON a.user_id=u.id AND a.status='ACTIVE'
      LEFT JOIN employee_profiles e ON e.user_id=u.id AND e.employment_status='ACTIVE'
      LEFT JOIN notification_preferences n ON n.user_id=u.id
      WHERE u.id=? AND u.organization_id=? AND u.status='ACTIVE'`,
      )
      .bind(userId, organizationId),
    db
      .prepare(
        `WITH p AS (SELECT * FROM admin_profiles WHERE user_id=? AND status='ACTIVE')
      SELECT permission_key FROM p JOIN template_permissions ON template_id=p.permission_template_id
      UNION SELECT permission_key FROM p JOIN admin_permission_overrides ON admin_id=p.id WHERE effect='ALLOW'
      EXCEPT SELECT permission_key FROM p JOIN admin_permission_overrides ON admin_id=p.id WHERE effect='DENY'`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT s.id,m.admin_id,e.employee_id FROM stores s
      LEFT JOIN admin_store_assignments m ON m.store_id=s.id AND m.admin_id=(SELECT id FROM admin_profiles WHERE user_id=? AND status='ACTIVE')
      LEFT JOIN employee_store_assignments e ON e.store_id=s.id AND e.status='ACTIVE'
        AND e.employee_id=(SELECT id FROM employee_profiles WHERE user_id=? AND employment_status='ACTIVE')
      WHERE s.organization_id=? AND s.status='ACTIVE' AND (m.admin_id IS NOT NULL OR e.employee_id IS NOT NULL) ORDER BY s.id`,
      )
      .bind(userId, userId, organizationId),
  ]);
  const row = accounts.results[0];
  if (!row) throw new ApiError("AUTH_REQUIRED");
  const owner = row.owner === 1;
  return MeSchema.parse({
    userId,
    displayName: row.displayName,
    preferredLanguage: row.preferredLanguage,
    employeeId: row.employeeId,
    adminId: row.adminId,
    isSuperAdmin: owner,
    permissions: owner
      ? MeSchema.shape.permissions.element.options
      : grants.results.map((r) => r.permission_key),
    adminStoreScope: {
      allStores: owner || row.allStores === 1,
      storeIds: stores.results.filter((r) => r.admin_id).map((r) => r.id),
    },
    employeeStoreIds: stores.results.filter((r) => r.employee_id).map((r) => r.id),
    pushEnabled: row.pushEnabled === 1,
    serverTime: new Date().toISOString(),
  });
}
