import { applyD1Migrations } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { db, migrations, migrate, run, scalar } from './db';
import { getTableConfig, SQLiteTable } from 'drizzle-orm/sqlite-core';
import { is } from 'drizzle-orm';
import * as schema from '../src/index';

it('migrates an empty D1 and checks integrity', async () => {
  await migrate();
  expect(await scalar('PRAGMA quick_check')).toBe('ok');
  expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
});
it('upgrades a populated auth database and safely reruns', async () => {
  await applyD1Migrations(db, migrations.slice(0, 1));
  await run(
    "INSERT INTO user(id,name,email,username,createdAt,updatedAt) VALUES('old','Demo','test@ordo.invalid','demo',0,0)",
  );
  await migrate();
  await migrate();
  expect(await scalar("SELECT username FROM user WHERE id='old'")).toBe('demo');
});

it('resolves cyclic Drizzle references and matches every physical column', async () => {
  await migrate();
  const tables = Object.values(schema).filter((value): value is Extract<typeof value, SQLiteTable> =>
    is(value, SQLiteTable),
  );
  expect(tables).toHaveLength(54);
  for (const table of tables) {
    const config = getTableConfig(table);
    const columns = await db.prepare(`PRAGMA table_info("${config.name}")`).all();
    expect(columns.results.map((c) => [c.name, c.type, c.notnull])).toEqual(
      config.columns.map((c) => [c.name, c.getSQLType().toUpperCase(), Number(c.notNull)]),
    );
    for (const key of config.foreignKeys) expect(key.reference().foreignTable).toBeDefined();
  }
});

it('installs all strict tables, triggers, named indexes and the OPEN predicate', async () => {
  await migrate();
  expect(
    await scalar("SELECT count(*) FROM sqlite_master WHERE type='table' AND sql LIKE '% STRICT'"),
  ).toBe(47);
  expect(await scalar("SELECT count(*) FROM sqlite_master WHERE type='trigger'")).toBe(124);
  expect(
    await scalar(
      "SELECT count(*) FROM sqlite_master WHERE type='index' AND sql IS NOT NULL AND name NOT LIKE '_cf_%'",
    ),
  ).toBe(34);
  expect(await scalar("SELECT sql FROM sqlite_master WHERE name='ux_one_open_session'")).toContain(
    "WHERE status='OPEN'",
  );
});
