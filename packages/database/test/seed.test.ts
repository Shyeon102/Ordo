import { it, expect } from 'vitest';
import { seed } from '../src/seed';
import { db, migrate, scalar } from './db';
import { assertClosingTotals, currentReport } from '../src/revisions';
import { run, stmt } from './db';
import { availabilityCoverage } from '../src/availability';

it('loads a complete four-store fixture without credentials', async () => {
  await migrate();
  await seed(db);
  expect(await scalar('SELECT count(*) FROM stores')).toBe(4);
  expect(
    await scalar("SELECT count(*) FROM employee_store_assignments WHERE employee_id='worker-a'"),
  ).toBe(4);
  expect(await scalar('SELECT count(DISTINCT status) FROM work_sessions')).toBe(3);
  expect(await scalar("SELECT count(*) FROM monthly_closings WHERE status='APPROVED'")).toBe(1);
  expect(await scalar('SELECT count(*) FROM account')).toBe(0);
  expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  await expect(seed(db)).rejects.toThrow(/UNIQUE/);
});

it('requires current calculations and reconciled snapshots on resubmission', async () => {
  await migrate();
  await seed(db);
  await expect(
    run("UPDATE monthly_closings SET status='OPEN',current_revision_id=NULL WHERE id='nov'"),
  ).rejects.toThrow(/closing_invalid_reopen/);
  await run(
    "UPDATE monthly_closing_revisions SET returned_by='office',returned_at=2000000000000,return_reason='fixture'",
  );
  await run("UPDATE monthly_closings SET status='OPEN',current_revision_id=NULL WHERE id='nov'");
  await run(
    "INSERT INTO monthly_closing_revisions(id,organization_id,monthly_closing_id,version,submitted_by,submitted_at) VALUES('nov-2','demo','nov',2,'manager-north',2000000000001)",
  );
  const check = () => assertClosingTotals(db, 'demo', 'nov-2').run();
  await expect(check()).rejects.toThrow(/CHECK/);
  await run("INSERT INTO monthly_closing_calculation_items VALUES('demo','nov-2','calc',3600,0,3600)");
  await expect(check()).rejects.toThrow(/CHECK/);
  const snapshot = (seconds: number) =>
    stmt(
      "INSERT INTO monthly_closing_snapshots VALUES('demo','nov-2','worker-a','Demo',?,0,?,0)",
      seconds,
      seconds,
    );
  await expect(db.batch([snapshot(1), assertClosingTotals(db, 'demo', 'nov-2')])).rejects.toThrow(
    /CHECK/,
  );
  await snapshot(3600).run();
  await check();
  await run("UPDATE work_sessions SET revision=1 WHERE id='done'");
  await expect(check()).rejects.toThrow(/CHECK/);
});

it('reads frozen report rows only with current source approval, grants and scope', async () => {
  await migrate();
  await seed(db);
  await run(
    "INSERT INTO monthly_report_revisions VALUES('report','demo',2026,11,1,'fixture','office',0,NULL)",
  );
  await run("INSERT INTO monthly_report_sources VALUES('demo','report','north','nov-1')");
  await run(
    "INSERT INTO monthly_report_snapshots VALUES('demo','report','worker-a','Frozen',3600,0,3600,NULL,NULL)",
  );
  await run('UPDATE monthly_report_revisions SET sealed_at=1');
  const read = async (user: string) => (await currentReport(db, 'auth-' + user, 'report')).results;
  expect(await read('owner')).toMatchObject([{ employee_name: 'Frozen' }]);
  expect(await read('office')).toEqual([]);
  await run(
    "INSERT INTO admin_permission_overrides VALUES('demo','admin-manager-south','report.read','ALLOW','owner',0)",
  );
  expect(await read('manager-south')).toEqual([]);
  await run("INSERT INTO admin_store_assignments VALUES('demo','admin-manager-south','north')");
  expect(await read('manager-south')).toHaveLength(1);
  await run("UPDATE admin_permission_overrides SET effect='DENY'");
  expect(await read('manager-south')).toEqual([]);
  await run(
    "UPDATE monthly_closing_revisions SET returned_by='office',returned_at=2000000000000,return_reason='fixture'",
  );
  await run("UPDATE monthly_closings SET status='OPEN',current_revision_id=NULL WHERE id='nov'");
  expect(await read('owner')).toEqual([]);
});

it('requires whole-window coverage, preferring overrides and preserving UNSET', async () => {
  await migrate();
  await seed(db);
  const cover = (end: number, date = '2026-11-02') =>
    availabilityCoverage(db, 'demo', 'worker-a', date, 600, end);
  expect(await cover(840)).toBe('COVERED');
  expect(await cover(841)).toBe('BLOCKED');
  expect(await cover(720, '2026-11-03')).toBe('UNSET');
  await run("INSERT INTO recurring_availability_windows VALUES('next','demo','mon',840,900)");
  expect(await cover(900)).toBe('COVERED');
  await run(
    "INSERT INTO availability_overrides VALUES('special','demo','worker-a','2026-11-02','PARTIAL',NULL,'owner',0,0)",
  );
  expect(await cover(700)).toBe('INVALID');
  await run(
    "INSERT INTO availability_override_windows VALUES('a','demo','special',600,650),('b','demo','special',660,780)",
  );
  expect(await cover(700)).toBe('BLOCKED');
});
