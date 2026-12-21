import { beforeEach, expect, it } from 'vitest';
import { guardedWrite, readVersion, requireChange } from '../src/write';
import { db, migrate, run, scalar, stmt } from './db';

beforeEach(async () => {
  await migrate();
  await run("INSERT INTO organizations(id,name,created_at,updated_at) VALUES('o','Demo',0,0)");
});

it('commits one racing writer and rejects stale and missing versions', async () => {
  const v = await readVersion(db, 'o');
  const write = (name: string) =>
    guardedWrite(db, v, [stmt("UPDATE organizations SET name=? WHERE id='o'", name), requireChange(db)]);
  const results = await Promise.allSettled([write('left'), write('right')]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  await expect(write('stale')).rejects.toThrow(/CHECK/);
  expect((await readVersion(db, 'o')).version).toBe(1);
  await expect(
    guardedWrite(db, { ...v, organizationId: 'missing' }, [stmt("UPDATE organizations SET name='bad'")]),
  ).rejects.toThrow(/CHECK/);
  expect(['left', 'right']).toContain(await scalar('SELECT name FROM organizations'));
  expect(await scalar('SELECT count(*) FROM transaction_assertions')).toBe(0);
});

it('distinguishes a successful zero-row update from an assertion failure', async () => {
  const miss = stmt("UPDATE organizations SET name='ignored' WHERE id='absent'");
  await db.batch([miss, stmt("UPDATE organizations SET name='committed'")]);
  await expect(
    guardedWrite(db, await readVersion(db, 'o'), [
      stmt("UPDATE organizations SET name='rollback'"),
      miss,
      requireChange(db),
    ]),
  ).rejects.toThrow(/CHECK/);
  expect(await scalar('SELECT name FROM organizations')).toBe('committed');
  expect((await readVersion(db, 'o')).version).toBe(0);
});
