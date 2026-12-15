import { idSchema } from "@ordo/contracts";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { ApiError, type ApiEnv } from "./errors.js";

const sessionSchema = z.object({
  session: z.object({ userId: idSchema, expiresAt: z.date() }),
  user: z.object({ id: idSchema, banned: z.literal(false).nullish() }),
});

const activeAccount = z.object({
  authUserId: idSchema,
  userId: idSchema,
  organizationId: idSchema,
  banned: z.literal(false),
  userStatus: z.literal("ACTIVE"),
  organizationStatus: z.literal("ACTIVE"),
});

export type Actor = Readonly<{ userId: string; organizationId: string }>;

export type AccessAdapter = {
  getSession(input: { headers: Headers }): Promise<unknown>;
  findAccount(authUserId: string): Promise<unknown>;
  authorize(actor: Actor, request: Request): Promise<{
    inScope: boolean;
    permitted: boolean;
  }>;
};

// Only the middleware translates dependency outcomes into public errors.
async function readAccess<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch {
    throw new ApiError("TEMPORARILY_UNAVAILABLE");
  }
}

async function authenticate(adapter: AccessAdapter, headers: Headers): Promise<Actor> {
  const result = sessionSchema.safeParse(await readAccess(() => adapter.getSession({ headers })));
  if (!result.success) throw new ApiError("AUTH_REQUIRED");
  const { session, user } = result.data;
  if (session.userId !== user.id || session.expiresAt.getTime() <= Date.now()) {
    throw new ApiError("AUTH_REQUIRED");
  }
  const account = activeAccount.safeParse(await readAccess(() => adapter.findAccount(user.id)));
  if (!account.success || account.data.authUserId !== user.id) throw new ApiError("AUTH_REQUIRED");
  const { userId, organizationId } = account.data;
  return Object.freeze({ userId, organizationId });
}

type ProtectedEnv = { Variables: ApiEnv["Variables"] & { actor: Actor } };

export function requireAccess(adapter: AccessAdapter) {
  return createMiddleware<ProtectedEnv>(async (c, next) => {
    const actor = await authenticate(adapter, c.req.raw.headers);
    const decision = await readAccess(() => adapter.authorize(actor, c.req.raw));
    if (decision?.inScope !== true) throw new ApiError("RESOURCE_NOT_FOUND");
    if (decision.permitted !== true) throw new ApiError("FORBIDDEN");
    c.set("actor", actor);
    await next();
  });
}
