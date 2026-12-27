export interface WriteVersion {
  organizationId: string;
  version: number;
}

/** Read before validating any mutable state. D1Database uses the primary. */
export async function readVersion(db: D1Database, organizationId: string): Promise<WriteVersion> {
  const version = await db
    .prepare('SELECT version FROM organization_write_versions WHERE organization_id=?')
    .bind(organizationId)
    .first<number>('version');
  if (version === null) throw new Error('Unknown organization');
  return { organizationId, version };
}

/** Only server-authored prepared statements. Append requireChange after each
 * conditional single-row mutation, before any other DML. */
export function requireChange(db: D1Database) {
  return db
    .prepare('INSERT INTO transaction_assertions VALUES (?,changes()=1)')
    .bind(crypto.randomUUID());
}

export function guardedWrite(db: D1Database, expected: WriteVersion, writes: D1PreparedStatement[]) {
  if (!writes.length) throw new Error('Empty mutation');
  const { organizationId, version } = expected;
  const key = crypto.randomUUID();
  return db.batch([
    db
      .prepare(
        `INSERT INTO transaction_assertions VALUES (?,COALESCE((
      SELECT version=? FROM organization_write_versions WHERE organization_id=?),0))`,
      )
      .bind(key, version, organizationId),
    ...writes,
    db
      .prepare('UPDATE organization_write_versions SET version=version+1 WHERE organization_id=?')
      .bind(organizationId),
    requireChange(db),
  ]);
}
