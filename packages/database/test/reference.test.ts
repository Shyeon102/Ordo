import { beforeEach, expect, it } from 'vitest';
import { db, migrate, run, scalar, stmt } from './db';
import { guardedWrite, requireChange } from '../src/write';
import { publishDrafts } from '../src/revisions';

// Numbering follows docs/database/tests/test_reference_schema.py.

const v = { organizationId: 'o', version: 0 };
const assign = (store: string) =>
  run("INSERT INTO employee_store_assignments VALUES('o','e',?,'ACTIVE','admin',0,0)", store);
beforeEach(async () => {
  await migrate();
  await run("INSERT INTO organizations VALUES('o','Demo','ACTIVE',0,0),('other','Other','ACTIVE',0,0)");
  for (const id of ['admin', 'u', 'v', 'foreign']) {
    const org = id === 'foreign' ? 'other' : 'o';
    await run(
      'INSERT INTO user(id,name,username,email,createdAt,updatedAt) VALUES(?,?,?,?,0,0)',
      id,
      id,
      id,
      id + '@ordo.invalid',
    );
    await run(
      "INSERT INTO users(id,organization_id,auth_user_id,display_name,status,created_at,updated_at) VALUES(?,?,?,?,'ACTIVE',0,0)",
      id,
      org,
      id,
      id,
    );
  }
  await run(
    "INSERT INTO employee_profiles(id,organization_id,user_id,color,created_at,updated_at) VALUES('e','o','u','#123456',0,0),('f','o','v','#123456',0,0),('x','other','foreign','#123456',0,0)",
  );
  await run(
    "INSERT INTO stores(id,organization_id,name,created_at,updated_at) VALUES('a','o','A',0,0),('b','o','B',0,0),('z','other','Z',0,0)",
  );
  for (const store of ['a', 'b']) {
    await run(
      "INSERT INTO store_networks(id,organization_id,store_id,ip_range,created_by,created_at,updated_at) VALUES(?,'o',?,'192.0.2.1/32','admin',0,0)",
      'n' + store,
      store,
    );
    await assign(store);
  }
});

const session = (
  id = 'w',
  store = 'a',
  clockIn: string | null = null,
  start: number | string = 1000,
  end: number | null = null,
) =>
  stmt(
    "INSERT INTO work_sessions(id,organization_id,employee_id,store_id,clock_in_event_id,started_at,ended_at,status,revision,created_at,updated_at) VALUES(?,'o','e',?,?,?,?,?,0,0,0)",
    id,
    store,
    clockIn,
    start,
    end,
    end === null ? 'OPEN' : 'COMPLETED',
  );
const event = (network = 'na') =>
  stmt("INSERT INTO attendance_events VALUES('i','o','e','a','IN',1000,?,0)", network);
const shift = async (id: string, store = 'a', start = 1000) => {
  await run("INSERT INTO shifts VALUES(?,'o',?,'2026-12-01',NULL,NULL,'admin',0,0)", id, store);
  await run(
    "INSERT INTO shift_revisions VALUES(?,'o',?,'e',NULL,'ASSIGNED',?,?,NULL,'admin',0)",
    'r' + id,
    id,
    start,
    start + 1000,
  );
};
const closing = () =>
  db.batch([
    stmt("INSERT INTO monthly_closings VALUES('m','o','a',2026,12,'OPEN',NULL,0,0)"),
    stmt(
      "INSERT INTO monthly_closing_revisions(id,organization_id,monthly_closing_id,version,submitted_by,submitted_at) VALUES('mr','o','m',1,'admin',0)",
    ),
  ]);
const snapshot = (employee = 'e') =>
  run("INSERT INTO monthly_closing_snapshots VALUES('o','mr',?,?,3600,1800,1800,0)", employee, employee);
const submit = () =>
  db.batch([
    stmt("UPDATE monthly_closing_revisions SET sealed_at=1 WHERE id='mr'"),
    stmt("UPDATE monthly_closings SET current_revision_id='mr',status='SUBMITTED' WHERE id='m'"),
  ]);
const approve = () =>
  db.batch([
    stmt("UPDATE monthly_closing_revisions SET approved_by='admin',approved_at=2 WHERE id='mr'"),
    stmt("UPDATE monthly_closings SET status='APPROVED' WHERE id='m'"),
  ]);

it('01 enforces scoped foreign keys', async () => {
  expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  await expect(assign('z')).rejects.toThrow(/FOREIGN KEY/);
});
it('02 rejects duplicate assignments', async () => {
  await expect(assign('a')).rejects.toThrow(/UNIQUE/);
});
it('03 replaces one OPEN only with explicit matching confirmation', async () => {
  await session().run();
  await expect(session('w2', 'b').run()).rejects.toThrow(/history_key_conflict/);
  const replace = (id: string, revision: number) =>
    guardedWrite(db, v, [
      stmt(
        "UPDATE work_sessions SET status='INCOMPLETE',revision=revision+1 WHERE id=? AND employee_id='e' AND status='OPEN' AND revision=?",
        id,
        revision,
      ),
      requireChange(db),
      stmt(
        "INSERT INTO attendance_exceptions(id,organization_id,employee_id,store_id,work_session_id,exception_type,status,detected_at) VALUES('ex','o','e','a',?,'MISSING_OUT','OPEN',2000)",
        id,
      ),
      stmt("INSERT INTO attendance_events VALUES('new','o','e','b','IN',2000,'nb',2000)"),
      session('w2', 'b', 'new', 2000),
    ]);
  await expect(replace('w', 1)).rejects.toThrow(/CHECK/);
  await expect(replace('wrong', 0)).rejects.toThrow(/CHECK/);
  await replace('w', 0);
  expect(await stmt("SELECT status,ended_at FROM work_sessions WHERE id='w'").first()).toEqual({
    status: 'INCOMPLETE',
    ended_at: null,
  });
  expect(await scalar("SELECT count(*) FROM work_sessions WHERE status='OPEN'")).toBe(1);
});
it('04 checks event scope and preserves raw records', async () => {
  await expect(event('nb').run()).rejects.toThrow(/network_store_mismatch/);
  await event().run();
  await expect(session('w', 'b', 'i').run()).rejects.toThrow(/event_session_mismatch/);
  await session('w', 'a', 'i').run();
  await expect(run('UPDATE attendance_events SET occurred_at=2')).rejects.toThrow(/immutable_history/);
  await expect(run('DELETE FROM attendance_events')).rejects.toThrow(/immutable_history/);
});
it('05 rolls back earlier inserts on batch failure', async () => {
  await session().run();
  await expect(db.batch([event(), session('w2')])).rejects.toThrow(/history_key_conflict/);
  expect(await scalar('SELECT count(*) FROM attendance_events')).toBe(0);
});
it('06 fails closed on stale and missing versions', async () => {
  const guard = (org: string, version: number) =>
    stmt(
      "INSERT INTO transaction_assertions VALUES ('guard',COALESCE((SELECT version=? FROM organization_write_versions WHERE organization_id=?),0))",
      version,
      org,
    );
  await expect(db.batch([event(), guard('o', 99)])).rejects.toThrow(/CHECK/);
  expect(await scalar('SELECT count(*) FROM attendance_events')).toBe(0);
  await expect(guard('missing', 0).run()).rejects.toThrow(/CHECK/);
});
it('07 enforces append-only contract intervals', async () => {
  const contract = (id: string, from: string) =>
    run(
      "INSERT INTO contract_hours(id,organization_id,employee_id,weekly_minutes,effective_from,created_by,created_at) VALUES(?,'o','e',1200,?,'admin',0)",
      id,
      from,
    );
  await contract('c', '2026-01-01');
  await expect(contract('c2', '2026-12-01')).rejects.toThrow(/overlap/);
  await expect(run('UPDATE contract_hours SET weekly_minutes=1')).rejects.toThrow(/version_immutable/);
  await run("UPDATE contract_hours SET effective_until='2026-12-01'");
  await contract('c2', '2026-12-01');
});
it('08 prevents overlapping PARTIAL windows', async () => {
  await run(
    "INSERT INTO recurring_availabilities VALUES('a1','o','e',1,'PARTIAL','2026-01-01',NULL,'admin',0,0)",
  );
  const window = (id: string, a: number, b: number) =>
    run("INSERT INTO recurring_availability_windows VALUES(?,'o','a1',?,?)", id, a, b);
  await window('x', 600, 840);
  await window('y', 1080, 1380);
  await expect(window('z', 800, 900)).rejects.toThrow(/availability_overlap/);
});
it('09 separates drafts and blocks published cross-store overlaps', async () => {
  await shift('s1');
  await shift('s2', 'b', 1500);
  await run("UPDATE shifts SET published_revision_id='rs1' WHERE id='s1'");
  await run("UPDATE shifts SET draft_revision_id='rs2' WHERE id='s2'");
  await expect(run("UPDATE shifts SET published_revision_id='rs2' WHERE id='s2'")).rejects.toThrow(
    /published_shift_overlap/,
  );
  expect(await scalar("SELECT published_revision_id FROM shifts WHERE id='s2'")).toBeNull();
});
it('10 seals publication items', async () => {
  await shift('s1');
  await shift('s2', 'a', 2000);
  await run(
    "INSERT INTO schedule_publications VALUES('p','o','a','2026-12-01','2026-12-01','admin',0,NULL)",
  );
  const item = (id: string) =>
    run("INSERT INTO schedule_publication_items VALUES('o','p',?,?)", id, 'r' + id);
  await item('s1');
  await run('UPDATE schedule_publications SET sealed_at=1');
  await expect(item('s2')).rejects.toThrow(/publication_sealed/);
});
it('11 locks across linked months and preserves snapshots through reopening', async () => {
  await closing();
  await session().run();
  await run("INSERT INTO monthly_closings VALUES('jan','o','a',2027,1,'OPEN',NULL,0,0)");
  await run("INSERT INTO work_session_periods VALUES('o','w','m'),('o','w','jan')");
  await snapshot();
  await submit();
  await expect(run('UPDATE work_sessions SET started_at=5')).rejects.toThrow(/period_locked/);
  await expect(run("DELETE FROM work_session_periods WHERE monthly_closing_id='m'")).rejects.toThrow(
    /period_locked/,
  );
  await expect(snapshot('f')).rejects.toThrow(/snapshot_sealed/);
  await expect(run('DELETE FROM monthly_closing_snapshots')).rejects.toThrow(/immutable_history/);
  await approve();
  await expect(run('UPDATE work_sessions SET revision=2')).rejects.toThrow(/period_locked/);
  await run(
    "UPDATE monthly_closing_revisions SET returned_by='admin',returned_at=3,return_reason='test' WHERE id='mr'",
  );
  await run("UPDATE monthly_closings SET status='OPEN',current_revision_id=NULL WHERE id='m'");
  await run('UPDATE work_sessions SET started_at=5');
  await expect(snapshot('f')).rejects.toThrow(/snapshot_sealed/);
});
it('12 accepts only approved matching sources and seals report children', async () => {
  await closing();
  await snapshot();
  await submit();
  await run("INSERT INTO monthly_report_revisions VALUES('r','o',2026,12,1,'test','admin',0,NULL)");
  const source = (store = 'a') =>
    run("INSERT INTO monthly_report_sources VALUES('o','r',?,'mr')", store);
  await expect(source()).rejects.toThrow(/report_source_not_current_approved/);
  await approve();
  await expect(source('b')).rejects.toThrow(/report_source_not_current_approved/);
  await source();
  await run('UPDATE monthly_report_revisions SET sealed_at=3');
  await expect(
    run("INSERT INTO monthly_report_snapshots VALUES('o','r','e','e',1,0,1,NULL,NULL)"),
  ).rejects.toThrow(/snapshot_sealed/);
});
it('13 keeps one result per user, operation and key', async () => {
  const key = () => run("INSERT INTO idempotency_keys VALUES('o','u','clock_in','k','h','{}',0,100)");
  await key();
  await expect(key()).rejects.toThrow(/UNIQUE/);
});
it('14 rejects invalid durations and non-integer instants', async () => {
  await expect(session('w', 'a', null, 1000, 0).run()).rejects.toThrow(/CHECK/);
  await expect(session('w', 'a', null, 'bad').run()).rejects.toThrow(/INTEGER/);
});

it('blocks replacement and same-organization resource mismatches', async () => {
  await event().run();
  await expect(
    run("INSERT OR REPLACE INTO attendance_events VALUES('i','o','e','a','OUT',3000,'na',0)"),
  ).rejects.toThrow(/history_key_conflict/);
  expect(await scalar('SELECT event_type FROM attendance_events')).toBe('IN');
  await shift('s', 'b');
  await session().run();
  await expect(run("UPDATE work_sessions SET shift_revision_id='rs'")).rejects.toThrow(
    /resource_scope_mismatch/,
  );
});

it('serializes concurrent IN batches and leaves one event, session and audit', async () => {
  const outcomes = await Promise.allSettled(
    Array.from({ length: 10 }, (_, i) =>
      guardedWrite(db, v, [
        stmt("INSERT INTO attendance_events VALUES(?,'o','e','a','IN',1000,'na',0)", 'event' + i),
        session('work' + i, 'a', 'event' + i),
        stmt(
          "INSERT INTO audit_logs(id,organization_id,action,entity_type,entity_id,created_at) VALUES(?,'o','IN','session',?,0)",
          'audit' + i,
          'work' + i,
        ),
      ]),
    ),
  );
  expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  for (const table of ['attendance_events', 'work_sessions', 'audit_logs']) {
    expect(await scalar('SELECT count(*) FROM ' + table)).toBe(1);
  }
});

it('atomically swaps, rejects a stale draft and republishes cancellation history', async () => {
  await shift('s1');
  await shift('s2', 'a', 2000);
  await run("UPDATE shifts SET published_revision_id='r'||id");
  const draft = async (id: string, revision: string, start: number, kind = 'ASSIGNED') => {
    await run(
      "INSERT INTO shift_revisions VALUES(?,'o',?,'e',NULL,?,?,?,NULL,'admin',0)",
      revision,
      id,
      kind,
      start,
      start + 1000,
    );
    await run('UPDATE shifts SET draft_revision_id=? WHERE id=?', revision, id);
  };
  await draft('s1', 'swap1', 2000);
  await draft('s2', 'swap2', 1000);
  const publish = (version: number, publication: string, revisions: string[]) =>
    guardedWrite(db, { ...v, version }, [
      stmt(
        "INSERT INTO schedule_publications VALUES(?,'o','a','2026-12-01','2026-12-01','admin',0,NULL)",
        publication,
      ),
      ...publishDrafts(
        db,
        'o',
        publication,
        revisions.map((revisionId, i) => ({ shiftId: 's' + (i + 1), revisionId })),
        1,
      ),
    ]);
  await expect(publish(0, 'stale', ['swap1', 'rs2'])).rejects.toThrow(/CHECK/);
  expect(await scalar('SELECT count(*) FROM schedule_publications')).toBe(0);
  expect(await scalar("SELECT published_revision_id FROM shifts WHERE id='s1'")).toBe('rs1');
  await publish(0, 'first', ['swap1', 'swap2']);
  await draft('s1', 'cancel', 2000, 'CANCELLED');
  await publish(1, 'second', ['cancel']);
  expect(
    await scalar(
      "SELECT shift_revision_id FROM schedule_publication_items WHERE publication_id='first' AND shift_id='s1'",
    ),
  ).toBe('swap1');
  expect(await scalar("SELECT published_revision_id FROM shifts WHERE id='s1'")).toBe('cancel');
  await expect(run("DELETE FROM shift_revisions WHERE id='swap1'")).rejects.toThrow(/immutable_history/);
});
