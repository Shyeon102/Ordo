import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { drizzle } from 'drizzle-orm/d1';
import * as auth from './schema/auth.js';

export function createAuthAdapter(binding: D1Database): ReturnType<typeof drizzleAdapter> {
  return drizzleAdapter(drizzle(binding, { schema: auth }), {
    provider: 'sqlite',
    schema: {
      user: auth.userTable,
      session: auth.sessionTable,
      account: auth.accountTable,
      verification: auth.verificationTable,
      twoFactor: auth.twoFactorTable,
      rateLimit: auth.rateLimitTable,
    },
  });
}
