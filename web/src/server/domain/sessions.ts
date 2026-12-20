import { and, eq, gt } from "drizzle-orm";

import { session } from "@/db/auth-schema";
import type { Db } from "@/db/client";

import { NotFoundError } from "./actor";

/** The caller's live sessions. Tokens never leave the server. */
export const listSessions = async (
  db: Db,
  userId: string,
  currentSessionId: string
) => {
  const rows = await db
    .select({
      createdAt: session.createdAt,
      id: session.id,
      userAgent: session.userAgent,
    })
    .from(session)
    .where(and(eq(session.userId, userId), gt(session.expiresAt, new Date())))
    .orderBy(session.createdAt);
  return rows.map((row) => ({ ...row, current: row.id === currentSessionId }));
};

/** Makes a session count as just signed in, which adding a passkey requires. */
export const refreshSession = async (
  db: Db,
  sessionId: string
): Promise<void> => {
  await db
    .update(session)
    .set({ createdAt: new Date() })
    .where(eq(session.id, sessionId));
};

export const revokeSession = async (
  db: Db,
  userId: string,
  sessionId: string
): Promise<void> => {
  const revoked = await db
    .delete(session)
    .where(and(eq(session.id, sessionId), eq(session.userId, userId)))
    .returning({ id: session.id });
  if (revoked.length === 0) {
    throw new NotFoundError("Session not found.");
  }
};
