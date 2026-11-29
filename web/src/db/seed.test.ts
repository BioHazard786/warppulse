import { count } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { incidents, monitors, results, rollups } from "@/db/schema";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { clearDemo, seedDemo } from "./seed";

const now = Date.UTC(2026, 10, 29, 12);

const setup = async () => {
  const db = createTestDb();
  const actor = await makeActor(db);
  await db.insert(monitors).values({
    id: "mine",
    name: "Mine",
    organizationId: actor.orgId,
    type: "http",
  });
  return { actor, db };
};

describe(seedDemo, () => {
  it("fills every chart range and can be rerun without duplicating", async () => {
    const { actor, db } = await setup();
    seedDemo(db, actor, now);
    const counts = async () => [
      (await db.select({ n: count() }).from(monitors))[0].n,
      (await db.select({ n: count() }).from(results))[0].n,
      (await db.select({ n: count() }).from(rollups))[0].n,
      (await db.select({ n: count() }).from(incidents))[0].n,
    ];
    const first = await counts();
    expect(first.every((n) => n > 1)).toBe(true);
    seedDemo(db, actor, now);
    await expect(counts()).resolves.toStrictEqual(first);
  });

  it("clears only its own rows", async () => {
    const { actor, db } = await setup();
    seedDemo(db, actor, now);
    clearDemo(db);
    const left = await db.select({ id: monitors.id }).from(monitors);
    expect(left).toStrictEqual([{ id: "mine" }]);
    const [{ n }] = await db.select({ n: count() }).from(results);
    expect(n).toBe(0);
  });
});
