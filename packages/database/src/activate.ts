import { v7 } from 'uuid';
import { hashPassword } from 'better-auth/crypto';
import { guardedWrite, requireChange, type WriteVersion } from './write.js';

/** Redeem an invitation already assigned to an Ordo identity by an authorized issuer.
 * The caller must rate-limit this path. No public account or privilege creation. */
export async function activateInvitation(
  db: D1Database,
  expected: WriteVersion,
  input: { userId: string; username: string; password: string; token: string },
) {
  const { userId, password, token } = input;
  if (
    !/^[a-zA-Z0-9_.]{3,30}$/.test(input.username) ||
    password.length < 12 ||
    password.length > 128 ||
    !token
  )
    throw new Error('Invalid invitation input');
  const username = input.username.toLowerCase();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  const authId = crypto.randomUUID();
  const hash = await hashPassword(password);
  const now = Date.now();
  const org = expected.organizationId;
  await guardedWrite(db, expected, [
    db
      .prepare(
        `UPDATE invitation SET usedAt=?,usedById=?
      WHERE tokenHash=? AND usedAt IS NULL AND expiresAt>? AND role IN ('admin','employee')
      AND id=(SELECT invitation_id FROM users WHERE id=? AND organization_id=?
        AND status='INVITED' AND auth_user_id IS NULL)
      AND EXISTS (SELECT 1 FROM users u JOIN user a ON a.id=u.auth_user_id
        JOIN organizations o ON o.id=u.organization_id
        WHERE a.id=invitation.invitedById AND u.organization_id=? AND u.status='ACTIVE'
          AND o.status='ACTIVE' AND a.banned=0)`,
      )
      .bind(now, authId, tokenHash, now, userId, org, org),
    requireChange(db),
    db
      .prepare(
        `INSERT INTO user(id,name,email,username,displayUsername,role,createdAt,updatedAt)
      SELECT ?,?,?,?,?,role,?,? FROM invitation WHERE tokenHash=? AND usedById=?`,
      )
      .bind(
        authId,
        username,
        username + '.' + authId + '@ordo.invalid',
        username,
        username,
        now,
        now,
        tokenHash,
        authId,
      ),
    db
      .prepare(
        `INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt)
      VALUES (?,?,'credential',?,?,?,?)`,
      )
      .bind(crypto.randomUUID(), authId, authId, hash, now, now),
    db
      .prepare(
        `UPDATE users SET auth_user_id=?,status='ACTIVE',updated_at=?
      WHERE id=? AND organization_id=? AND status='INVITED'`,
      )
      .bind(authId, now, userId, org),
    requireChange(db),
    db
      .prepare(
        `INSERT INTO audit_logs(id,organization_id,actor_user_id,action,entity_type,entity_id,created_at)
      VALUES (?, ?, ?, 'ACTIVATE', 'users', ?, ?)`,
      )
      .bind(v7(), org, userId, userId, now),
  ]);
  return authId;
}
