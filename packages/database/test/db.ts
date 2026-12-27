import { reset } from 'cloudflare:test';
import { beforeEach } from 'vitest';
import { env } from 'cloudflare:workers';
import { applyD1Migrations, type D1Migration } from 'cloudflare:test';

beforeEach(async () => {
  await reset();
});

const bindings = env as unknown as { DB: D1Database; MIGRATIONS: D1Migration[] };
export const db = bindings.DB;
export const migrations = bindings.MIGRATIONS;
export const migrate = () => applyD1Migrations(db, migrations);
export const stmt = (query: string, ...args: unknown[]) => db.prepare(query).bind(...args);
export const run = (query: string, ...args: unknown[]) => stmt(query, ...args).run();
export const scalar = async (query: string, ...args: unknown[]) =>
  Object.values((await stmt(query, ...args).first())!)[0];
