import { createHash, randomBytes } from "node:crypto";

import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { agents, monitorAgents, monitors } from "@/db/schema";

import { NotFoundError, requirePermission } from "./actor";
import type { Actor } from "./actor";
import { recordAudit } from "./audit";

// The engine bumps last_seen_at every 30 s while an agent is connected.
const ONLINE_WINDOW_MS = 90_000;

export const agentInput = z.object({
  location: z
    .string()
    .trim()
    .min(1, "Location is required")
    .max(32)
    .regex(/^[\w.-]+$/, "Letters, digits, dots and dashes only"),
  name: z.string().trim().min(1, "Name is required").max(100),
});

const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export const listAgents = async (db: Db, actor: Actor) => {
  requirePermission(actor, { agent: ["read"] });
  const rows = await db
    .select({
      createdAt: agents.createdAt,
      id: agents.id,
      lastSeenAt: agents.lastSeenAt,
      location: agents.location,
      name: agents.name,
    })
    .from(agents)
    .where(eq(agents.organizationId, actor.orgId))
    .orderBy(asc(agents.location), asc(agents.name));
  const now = Date.now();
  return rows.map((r) => ({
    ...r,
    online:
      r.lastSeenAt !== null && now - r.lastSeenAt.getTime() < ONLINE_WINDOW_MS,
  }));
};

/** Returns the plaintext token; it is never stored or shown again. */
export const createAgent = async (db: Db, actor: Actor, input: unknown) => {
  requirePermission(actor, { agent: ["create"] });
  const data = agentInput.parse(input);
  const token = `wpa_${randomBytes(32).toString("base64url")}`;
  const [row] = await db
    .insert(agents)
    .values({
      ...data,
      organizationId: actor.orgId,
      tokenHash: hashToken(token),
    })
    .returning({ id: agents.id });
  await recordAudit(db, actor, "agent.create", row.id, { name: data.name });
  return { id: row.id, token };
};

export const deleteAgent = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { agent: ["delete"] });
  const [row] = await db
    .select({ name: agents.name })
    .from(agents)
    .where(and(eq(agents.id, id), eq(agents.organizationId, actor.orgId)));
  if (!row) {
    throw new NotFoundError("Agent not found.");
  }
  const assigned = await db
    .select({ id: monitorAgents.monitorId })
    .from(monitorAgents)
    .where(eq(monitorAgents.agentId, id));
  await db.delete(agents).where(eq(agents.id, id));
  // Bump updated_at so the engine reloads the monitors that lost a location.
  if (assigned.length > 0) {
    await db
      .update(monitors)
      .set({ updatedAt: new Date() })
      .where(
        inArray(
          monitors.id,
          assigned.map((a) => a.id)
        )
      );
  }
  await recordAudit(db, actor, "agent.delete", id, { name: row.name });
};

export const assertAgentsOwned = async (
  db: Db,
  actor: Actor,
  ids: string[]
) => {
  if (ids.length === 0) {
    return;
  }
  const owned = await db
    .select({ id: agents.id })
    .from(agents)
    .where(
      and(inArray(agents.id, ids), eq(agents.organizationId, actor.orgId))
    );
  if (owned.length !== new Set(ids).size) {
    throw new NotFoundError("Agent not found.");
  }
};

export const setMonitorAgents = async (
  db: Db,
  monitorId: string,
  ids: string[]
) => {
  await db.delete(monitorAgents).where(eq(monitorAgents.monitorId, monitorId));
  if (ids.length > 0) {
    await db
      .insert(monitorAgents)
      .values([...new Set(ids)].map((agentId) => ({ agentId, monitorId })));
  }
};

export const monitorAgentIds = async (db: Db, monitorId: string) => {
  const rows = await db
    .select({ id: monitorAgents.agentId })
    .from(monitorAgents)
    .where(eq(monitorAgents.monitorId, monitorId));
  return rows.map((r) => r.id);
};
