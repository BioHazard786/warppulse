import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { count } from "drizzle-orm";
import { z } from "zod";

import { user } from "@/db/auth-schema";
import { db } from "@/db/index";
import { auth } from "@/lib/auth";

import {
  listSessions,
  refreshSession,
  revokeSession,
} from "../domain/sessions";
import { sessionMiddleware } from "../middleware";
import { createRateLimiter } from "../rate-limit";
import { getSessionContext } from "../session";

export const getSessionFn = createServerFn({ method: "GET" }).handler(() =>
  getSessionContext()
);

/** True until the first account exists, so /setup knows whether to show itself. */
export const needsSetupFn = createServerFn({ method: "GET" }).handler(
  async () => {
    const [{ n }] = await db.select({ n: count() }).from(user);
    return n === 0;
  }
);

export const listPasskeysFn = createServerFn({ method: "GET" })
  .middleware([sessionMiddleware])
  .handler(async () => {
    const rows = await auth.api.listPasskeys({ headers: getRequest().headers });
    return rows.map(({ createdAt, id, name }) => ({ createdAt, id, name }));
  });

const passwordLimiter = createRateLimiter({ max: 10, windowMs: 10 * 60_000 });

/** Asks for the password again instead of making someone sign out and back in. */
export const confirmPasswordFn = createServerFn({ method: "POST" })
  .middleware([sessionMiddleware])
  .validator(z.object({ password: z.string().min(1) }))
  .handler(async ({ context, data }) => {
    if (!passwordLimiter(context.session.userId)) {
      throw new Error("Too many attempts. Try again in a few minutes.");
    }
    await auth.api.verifyPassword({
      body: data,
      headers: getRequest().headers,
    });
    await refreshSession(db, context.session.id);
  });

export const listSessionsFn = createServerFn({ method: "GET" })
  .middleware([sessionMiddleware])
  .handler(({ context }) =>
    listSessions(db, context.session.userId, context.session.id)
  );

export const revokeSessionFn = createServerFn({ method: "POST" })
  .middleware([sessionMiddleware])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ context, data }) =>
    revokeSession(db, context.session.userId, data.id)
  );
