import { betterAuth } from 'better-auth';
import { username, admin, twoFactor } from 'better-auth/plugins';
import { beforeEach, expect, it } from 'vitest';
import {
  activateInvitation,
  createAuthAdapter,
  guardedWrite,
  readVersion,
  requireChange,
} from '../src/index';
import { db, migrate, run, scalar, stmt } from './db';

const token = crypto.randomUUID();
const input = { userId: 'u', token, username: 'NewUser', password: crypto.randomUUID() };
const version = { organizationId: 'o', version: 0 };
beforeEach(async () => {
  await migrate();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  await db.batch([
    stmt("INSERT INTO organizations VALUES('o','Demo','ACTIVE',0,0)"),
    stmt(
      "INSERT INTO user(id,name,username,email,createdAt,updatedAt) VALUES('issuer','Owner','owner','owner@ordo.invalid',0,0)",
    ),
    stmt(
      "INSERT INTO users(id,organization_id,auth_user_id,display_name,status,created_at,updated_at) VALUES('owner','o','issuer','Owner','ACTIVE',0,0)",
    ),
    stmt(
      "INSERT INTO invitation(id,invitedById,tokenHash,createdAt,expiresAt) VALUES('i','issuer',?,0,?)",
      hash,
      Date.now() + 60000,
    ),
    stmt(
      "INSERT INTO users(id,organization_id,invitation_id,display_name,created_at,updated_at) VALUES('u','o','i','Demo',0,0)",
    ),
    stmt(
      "INSERT INTO employee_profiles(id,organization_id,user_id,color,created_at,updated_at) VALUES('e','o','u','#abcdef',0,0)",
    ),
  ]);
});

it('rolls back the claim on username collision and rejects expired invitations', async () => {
  await expect(activateInvitation(db, version, { ...input, username: 'OWNER' })).rejects.toThrow(
    /UNIQUE/,
  );
  expect(await scalar('SELECT usedAt FROM invitation')).toBeNull();
  await run('UPDATE invitation SET expiresAt=1');
  await expect(activateInvitation(db, version, input)).rejects.toThrow(/CHECK/);
  expect(await scalar('SELECT count(*) FROM account')).toBe(0);
});

it('redeems once, signs in through the PoC adapter and revokes on termination', async () => {
  const id = await activateInvitation(db, version, input);
  await expect(activateInvitation(db, await readVersion(db, 'o'), input)).rejects.toThrow(/CHECK/);
  expect(await scalar('SELECT accountId FROM account WHERE userId=?', id)).toBe(id);
  const auth = betterAuth({
    baseURL: 'https://ordo.invalid',
    secret: crypto.randomUUID() + crypto.randomUUID(),
    database: createAuthAdapter(db),
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    plugins: [username(), admin({ defaultRole: 'employee' }), twoFactor()],
    rateLimit: { enabled: true, storage: 'database' },
  });
  const signed = await auth.api.signInUsername({
    body: { username: 'newuser', password: input.password },
  });
  expect(signed.user.id).toBe(id);
  expect(await scalar('SELECT count(*) FROM session')).toBe(1);
  await guardedWrite(db, await readVersion(db, 'o'), [
    stmt("UPDATE employee_profiles SET employment_status='TERMINATED' WHERE id='e'"),
    requireChange(db),
  ]);
  expect(await scalar("SELECT status FROM users WHERE id='u'")).toBe('TERMINATED');
  expect(await scalar('SELECT count(*) FROM session')).toBe(0);
  await expect(
    run(
      "INSERT INTO session(id,userId,token,expiresAt,createdAt,updatedAt) VALUES('s',?,?,1,0,0)",
      id,
      crypto.randomUUID(),
    ),
  ).rejects.toThrow(/inactive_account/);
});

it('prevents duplicate links and revokes live sessions on a Better Auth ban', async () => {
  const id = await activateInvitation(db, version, input);
  await expect(
    run(
      "INSERT INTO users(id,organization_id,auth_user_id,display_name,status,created_at,updated_at) VALUES('duplicate','o',?,'Synthetic','ACTIVE',0,0)",
      id,
    ),
  ).rejects.toThrow(/UNIQUE/);
  await run(
    "INSERT INTO session(id,userId,token,expiresAt,createdAt,updatedAt) VALUES('s',?,?,?,0,0)",
    id,
    crypto.randomUUID(),
    Date.now() + 60000,
  );
  const before = await readVersion(db, 'o');
  await run('UPDATE user SET banned=1 WHERE id=?', id);
  expect(await scalar('SELECT count(*) FROM session')).toBe(0);
  await expect(
    guardedWrite(db, before, [stmt("UPDATE users SET display_name='stale'")]),
  ).rejects.toThrow(/CHECK/);
});
