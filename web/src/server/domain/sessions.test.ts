import { describe, expect, it } from "vitest";

import { session } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import { createTestDb } from "@/test/db";
import { makeUser } from "@/test/factories";

import { NotFoundError } from "./actor";
import { listSessions, revokeSession } from "./sessions";

const HOUR = 3_600_000;

const addSession = async (db: Db, userId: string, expiresInMs = HOUR) => {
  const id = crypto.randomUUID();
  await db.insert(session).values({
    expiresAt: new Date(Date.now() + expiresInMs),
    id,
    token: `tok-${id}`,
    updatedAt: new Date(),
    userAgent: "UA",
    userId,
  });
  return id;
};

describe("own sessions", () => {
  it("lists only my live sessions and flags the current one, without tokens", async () => {
    const db = createTestDb();
    const me = await makeUser(db);
    const other = await makeUser(db);
    const current = await addSession(db, me.id);
    await addSession(db, me.id);
    await addSession(db, me.id, -HOUR);
    await addSession(db, other.id);
    const rows = await listSessions(db, me.id, current);
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.current).map((r) => r.id)).toStrictEqual([
      current,
    ]);
    expect(Object.keys(rows[0]).toSorted()).toStrictEqual([
      "createdAt",
      "current",
      "id",
      "userAgent",
    ]);
  });

  it("revokes only my own sessions", async () => {
    const db = createTestDb();
    const me = await makeUser(db);
    const other = await makeUser(db);
    const mine = await addSession(db, me.id);
    const theirs = await addSession(db, other.id);
    await expect(revokeSession(db, me.id, theirs)).rejects.toBeInstanceOf(
      NotFoundError
    );
    await revokeSession(db, me.id, mine);
    const left = await db.select({ id: session.id }).from(session);
    expect(left).toStrictEqual([{ id: theirs }]);
  });
});
