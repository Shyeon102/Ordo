// Better Auth 1.7.30 런타임 모델 기반 스키마 (scripts/gen-schema.mjs 로 생성 후 수동 보강).
// 규칙: boolean = integer mode:'boolean', date = integer timestamp_ms, PK = id text (better-auth 기본).
// 합성 이메일은 RFC 2606 의 비예약 TLD '.invalid' 를 사용해 절대 실주소가 되지 않게 한다.
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const userTable = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  // 내부 식별자 전용 (사용자 입력 아님): `${username}.${rand}@ordo.invalid`
  email: text('email').notNull(),
  emailVerified: integer('emailVerified', { mode: 'boolean' }).notNull().default(true),
  image: text('image'),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull(),
  username: text('username'),
  displayUsername: text('displayUsername'),
  role: text('role'),
  banned: integer('banned', { mode: 'boolean' }).default(false),
  banReason: text('banReason'),
  banExpires: integer('banExpires', { mode: 'timestamp_ms' }),
  twoFactorEnabled: integer('twoFactorEnabled', { mode: 'boolean' }).default(false),
}, (t) => [uniqueIndex('user_username_idx').on(t.username)]); // 로그인 조회 경로; 소문자 정규화 후 저장

export const sessionTable = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: integer('expiresAt', { mode: 'timestamp_ms' }).notNull(),
  token: text('token').notNull(),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull(),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  userId: text('userId').notNull(),
  impersonatedBy: text('impersonatedBy'),
}, (t) => [uniqueIndex('session_token_idx').on(t.token)]); // 세션 조회 키 — 반드시 유니크

export const accountTable = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('accountId').notNull(),
  providerId: text('providerId').notNull(),
  userId: text('userId').notNull(),
  accessToken: text('accessToken'),
  refreshToken: text('refreshToken'),
  idToken: text('idToken'),
  accessTokenExpiresAt: integer('accessTokenExpiresAt', { mode: 'timestamp_ms' }),
  refreshTokenExpiresAt: integer('refreshTokenExpiresAt', { mode: 'timestamp_ms' }),
  scope: text('scope'),
  // scrypt 해시(`salt:hex`) 저장 — 어떤 로그에도 기록하지 않는다
  password: text('password'),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull(),
});

export const verificationTable = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  // 관리자 발급 비밀번호 리셋 토큰: identifier = `admin-reset:${sha256(token)}`, value = userId
  value: text('value').notNull(),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull(),
  expiresAt: integer('expiresAt', { mode: 'timestamp_ms' }).notNull(),
});

export const twoFactorTable = sqliteTable('twoFactor', {
  id: text('id').primaryKey(),
  secret: text('secret').notNull(),
  backupCodes: text('backupCodes').notNull(),
  userId: text('userId').notNull(),
  verified: integer('verified', { mode: 'boolean' }).default(false),
  failedVerificationCount: integer('failedVerificationCount').default(0),
  lockedUntil: integer('lockedUntil', { mode: 'timestamp_ms' }),
});

// Better Auth 내장 rate limiter 의 storage:'database' 백엔드
// 주의: 1.7.30 drizzle 어댑터는 모델에 id 컬럼이 있어야 통과한다 (id = 랜덤 텍스트 PK)
export const rateLimitTable = sqliteTable('rateLimit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: integer('lastRequest').notNull(),
});

// 초대 전용 가입: 토큰 평문은 저장하지 않고 SHA-256 해시만 저장 (누출 시에도 무효화·무차별 대입 방어)
export const invitationTable = sqliteTable('invitation', {
  id: text('id').primaryKey(),
  tokenHash: text('tokenHash').notNull().unique(),
  role: text('role').notNull().default('employee'),
  invitedById: text('invitedById').notNull(),
  usernameHint: text('usernameHint'),
  note: text('note'),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull(),
  expiresAt: integer('expiresAt', { mode: 'timestamp_ms' }).notNull(),
  // 원자적 클레임: UPDATE invitation SET usedAt=? WHERE tokenHash=? AND usedAt IS NULL AND expiresAt>?
  usedAt: integer('usedAt', { mode: 'timestamp_ms' }),
  usedById: text('usedById'),
});

export type UserRow = typeof userTable.$inferSelect;
