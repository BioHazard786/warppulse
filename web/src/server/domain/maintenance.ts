import { and, desc, eq, inArray, lte } from "drizzle-orm";

import type { Db } from "@/db/client";
import { maintenanceWindows, monitors } from "@/db/schema";
import { maintenanceInput, REPEAT_PERIOD } from "@/lib/maintenance-schema";

import { NotFoundError, requirePermission } from "./actor";
import type { Actor } from "./actor";
import { recordAudit } from "./audit";

const DAY = 86_400_000;

/** Same rule as engine/internal/store.WindowActive: [start,end), optionally repeating. */
export const windowActive = (
  start: number,
  end: number,
  repeat: string,
  now: number
) => {
  if (now < start) {
    return false;
  }
  const period = REPEAT_PERIOD[repeat];
  if (!period) {
    return now < end;
  }
  return (now - start) % period < end - start;
};

/** The occurrence running at `now`, else the next one; one-off windows never move. */
export const windowOccurrence = (
  start: number,
  end: number,
  repeat: string,
  now: number
) => {
  const period = REPEAT_PERIOD[repeat];
  if (!period || now < start) {
    return { endsAt: end, startsAt: start };
  }
  const current = start + Math.floor((now - start) / period) * period;
  const startsAt = now < current + (end - start) ? current : current + period;
  return { endsAt: startsAt + (end - start), startsAt };
};

/** Percentage of the day starting at `day` (unix ms) that planned windows cover. */
export const maintenanceShare = (
  windows: { endsAt: number; repeat: string; startsAt: number }[],
  day: number
) => {
  let covered = 0;
  for (const w of windows) {
    // Daily slots would mark every single day, which says nothing about any of them.
    if (w.repeat === "daily") {
      continue;
    }
    const { endsAt, startsAt } = windowOccurrence(
      w.startsAt,
      w.endsAt,
      w.repeat,
      day
    );
    covered += Math.max(
      0,
      Math.min(endsAt, day + DAY) - Math.max(startsAt, day)
    );
  }
  return Math.min(100, (covered / DAY) * 100);
};

export const listMaintenance = async (db: Db, actor: Actor) => {
  requirePermission(actor, { maintenance: ["read"] });
  return db
    .select()
    .from(maintenanceWindows)
    .where(eq(maintenanceWindows.organizationId, actor.orgId))
    .orderBy(desc(maintenanceWindows.startsAt));
};

export const createMaintenance = async (
  db: Db,
  actor: Actor,
  input: unknown
) => {
  requirePermission(actor, { maintenance: ["create"] });
  const data = maintenanceInput.parse(input);
  if (data.monitorIds.length > 0) {
    const owned = await db
      .select({ id: monitors.id })
      .from(monitors)
      .where(
        and(
          inArray(monitors.id, data.monitorIds),
          eq(monitors.organizationId, actor.orgId)
        )
      );
    if (owned.length !== new Set(data.monitorIds).size) {
      throw new NotFoundError("Monitor not found.");
    }
  }
  const [row] = await db
    .insert(maintenanceWindows)
    .values({
      endsAt: new Date(data.endsAt),
      monitorIds: data.monitorIds,
      organizationId: actor.orgId,
      repeat: data.repeat,
      startsAt: new Date(data.startsAt),
      title: data.title,
    })
    .returning({ id: maintenanceWindows.id });
  await recordAudit(db, actor, "maintenance.create", row.id, {
    title: data.title,
  });
  return row.id;
};

export const deleteMaintenance = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { maintenance: ["delete"] });
  const deleted = await db
    .delete(maintenanceWindows)
    .where(
      and(
        eq(maintenanceWindows.id, id),
        eq(maintenanceWindows.organizationId, actor.orgId)
      )
    )
    .returning({ id: maintenanceWindows.id });
  if (deleted.length === 0) {
    throw new NotFoundError("Maintenance window not found.");
  }
  await recordAudit(db, actor, "maintenance.delete", id);
};

/** Windows covering `now` (unix ms), for banners and status pages. No permission check: callers pass a trusted orgId. */
export const activeMaintenance = async (db: Db, orgId: string, now: number) => {
  const rows = await db
    .select()
    .from(maintenanceWindows)
    .where(
      and(
        eq(maintenanceWindows.organizationId, orgId),
        lte(maintenanceWindows.startsAt, new Date(now))
      )
    );
  return rows.filter((w) =>
    windowActive(w.startsAt.getTime(), w.endsAt.getTime(), w.repeat, now)
  );
};

/** Every window of the workspace, for status pages. No permission check: callers pass a trusted orgId. */
export const orgMaintenance = (db: Db, orgId: string) =>
  db
    .select()
    .from(maintenanceWindows)
    .where(eq(maintenanceWindows.organizationId, orgId));
