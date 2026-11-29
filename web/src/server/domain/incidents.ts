import { and, asc, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";

import { user } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import {
  incidents,
  incidentUpdates,
  monitors,
  snapshots,
  statusPages,
} from "@/db/schema";
import { can } from "@/lib/access";

import { NotFoundError, requirePermission } from "./actor";
import type { Actor } from "./actor";
import { recordAudit } from "./audit";

export type IncidentFilter = "active" | "resolved" | "all";

const filterWhere = (orgId: string, filter: IncidentFilter) => {
  const org = eq(incidents.organizationId, orgId);
  if (filter === "active") {
    return and(org, ne(incidents.status, "resolved"));
  }
  if (filter === "resolved") {
    return and(org, eq(incidents.status, "resolved"));
  }
  return org;
};

export const listIncidents = async (
  db: Db,
  actor: Actor,
  filter: IncidentFilter = "all",
  limit = 100
) => {
  requirePermission(actor, { incident: ["read"] });
  return db
    .select({
      acknowledgedAt: incidents.acknowledgedAt,
      id: incidents.id,
      monitorId: incidents.monitorId,
      monitorName: monitors.name,
      resolvedAt: incidents.resolvedAt,
      startedAt: incidents.startedAt,
      status: incidents.status,
      title: incidents.title,
    })
    .from(incidents)
    .leftJoin(monitors, eq(monitors.id, incidents.monitorId))
    .where(filterWhere(actor.orgId, filter))
    .orderBy(desc(incidents.startedAt))
    .limit(limit);
};

const findOwned = async (db: Db, actor: Actor, id: string) => {
  const [row] = await db
    .select()
    .from(incidents)
    .where(
      and(eq(incidents.id, id), eq(incidents.organizationId, actor.orgId))
    );
  if (!row) {
    throw new NotFoundError("Incident not found.");
  }
  return row;
};

export const getIncident = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { incident: ["read"] });
  const inc = await findOwned(db, actor, id);
  const updates = await db
    .select({
      author: user.name,
      createdAt: incidentUpdates.createdAt,
      id: incidentUpdates.id,
      message: incidentUpdates.message,
      source: incidentUpdates.source,
      status: incidentUpdates.status,
    })
    .from(incidentUpdates)
    .leftJoin(user, eq(user.id, incidentUpdates.authorId))
    .where(eq(incidentUpdates.incidentId, id))
    .orderBy(asc(incidentUpdates.createdAt));
  const shots = can(actor.role, { snapshot: ["read"] })
    ? await db
        .select()
        .from(snapshots)
        .where(eq(snapshots.incidentId, inc.id))
        .orderBy(asc(snapshots.takenAt))
    : [];
  return { ...inc, snapshots: shots, updates };
};

export const acknowledgeIncident = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { incident: ["update"] });
  const inc = await findOwned(db, actor, id);
  if (inc.status !== "open") {
    throw new Error("Only open incidents can be acknowledged.");
  }
  const now = new Date();
  await db
    .update(incidents)
    .set({
      acknowledgedAt: now,
      acknowledgedBy: actor.userId,
      status: "acknowledged",
    })
    .where(eq(incidents.id, id));
  await db.insert(incidentUpdates).values({
    authorId: actor.userId,
    incidentId: id,
    message: "Acknowledged; alert reminders paused.",
    source: "manual",
    status: "acknowledged",
  });
  await recordAudit(db, actor, "incident.acknowledge", id);
};

export const incidentUpdateInput = z.object({
  message: z.string().trim().min(1, "Write an update").max(5000),
  status: z.enum(["open", "acknowledged", "resolved"]),
});

export const postIncidentUpdate = async (
  db: Db,
  actor: Actor,
  id: string,
  input: unknown
) => {
  requirePermission(actor, { incident: ["update"] });
  const { message, status } = incidentUpdateInput.parse(input);
  await findOwned(db, actor, id);
  await db
    .update(incidents)
    .set({ resolvedAt: status === "resolved" ? new Date() : null, status })
    .where(eq(incidents.id, id));
  await db.insert(incidentUpdates).values({
    authorId: actor.userId,
    incidentId: id,
    message,
    source: "manual",
    status,
  });
  await recordAudit(db, actor, "incident.update", id, { status });
};

export const manualIncidentInput = z.object({
  message: z.string().trim().min(1).max(5000),
  statusPageId: z.string().min(1),
  title: z.string().trim().min(1).max(200),
});

/** An incident written by a human straight onto a status page (no monitor behind it). */
export const createManualIncident = async (
  db: Db,
  actor: Actor,
  input: unknown
) => {
  requirePermission(actor, { incident: ["update"] });
  const data = manualIncidentInput.parse(input);
  const [page] = await db
    .select({ id: statusPages.id })
    .from(statusPages)
    .where(
      and(
        eq(statusPages.id, data.statusPageId),
        eq(statusPages.organizationId, actor.orgId)
      )
    );
  if (!page) {
    throw new NotFoundError("Status page not found.");
  }
  const [row] = await db
    .insert(incidents)
    .values({
      organizationId: actor.orgId,
      statusPageId: page.id,
      title: data.title,
    })
    .returning({ id: incidents.id });
  await db.insert(incidentUpdates).values({
    authorId: actor.userId,
    incidentId: row.id,
    message: data.message,
    source: "manual",
    status: "open",
  });
  await recordAudit(db, actor, "incident.create", row.id, {
    title: data.title,
  });
  return row.id;
};
