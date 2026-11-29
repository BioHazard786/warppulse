import { randomBytes } from "node:crypto";

import { and, asc, eq, inArray } from "drizzle-orm";

import type { Db } from "@/db/client";
import type { JsonObject } from "@/db/schema";
import {
  monitorChannels,
  monitors,
  monitorState,
  notificationChannels,
} from "@/db/schema";
import { monitorInput, monitorTarget } from "@/lib/monitor-schema";
import type { MonitorData } from "@/lib/monitor-schema";
import { sealSecret } from "@/lib/secrets";

import { ForbiddenError, NotFoundError, requirePermission } from "./actor";
import type { Actor } from "./actor";
import { assertAgentsOwned, monitorAgentIds, setMonitorAgents } from "./agents";
import { recordAudit } from "./audit";

const newPushToken = () => randomBytes(24).toString("base64url");

export const listMonitors = async (db: Db, actor: Actor) => {
  requirePermission(actor, { monitor: ["read"] });
  const rows = await db
    .select({
      config: monitors.config,
      discoveredKey: monitors.discoveredKey,
      enabled: monitors.enabled,
      id: monitors.id,
      intervalSeconds: monitors.intervalSeconds,
      lastCheckedAt: monitorState.lastCheckedAt,
      lastLatencyMs: monitorState.lastLatencyMs,
      lastMessage: monitorState.lastMessage,
      managed: monitors.managed,
      name: monitors.name,
      since: monitorState.since,
      status: monitorState.status,
      tags: monitors.tags,
      type: monitors.type,
    })
    .from(monitors)
    .leftJoin(monitorState, eq(monitorState.monitorId, monitors.id))
    .where(eq(monitors.organizationId, actor.orgId))
    .orderBy(asc(monitors.name));
  return rows.map(({ config, ...r }) => ({
    ...r,
    status: r.enabled ? (r.status ?? "pending") : "paused",
    target: monitorTarget(r.type, config),
  }));
};

const findOwned = async (db: Db, actor: Actor, id: string) => {
  const [row] = await db
    .select()
    .from(monitors)
    .where(and(eq(monitors.id, id), eq(monitors.organizationId, actor.orgId)));
  if (!row) {
    throw new NotFoundError("Monitor not found.");
  }
  return row;
};

export const getMonitor = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { monitor: ["read"] });
  const { secret, ...row } = await findOwned(db, actor, id);
  const links = await db
    .select({ id: monitorChannels.channelId })
    .from(monitorChannels)
    .where(eq(monitorChannels.monitorId, id));
  const [state] = await db
    .select()
    .from(monitorState)
    .where(eq(monitorState.monitorId, id));
  return {
    ...row,
    agentIds: await monitorAgentIds(db, id),
    channelIds: links.map((l) => l.id),
    hasSecret: secret !== null,
    state: state ?? null,
  };
};

const assertChannelsOwned = async (db: Db, actor: Actor, ids: string[]) => {
  if (ids.length === 0) {
    return;
  }
  const owned = await db
    .select({ id: notificationChannels.id })
    .from(notificationChannels)
    .where(
      and(
        inArray(notificationChannels.id, ids),
        eq(notificationChannels.organizationId, actor.orgId)
      )
    );
  if (owned.length !== new Set(ids).size) {
    throw new NotFoundError("Notification channel not found.");
  }
};

/** undefined keeps the stored secret, {} clears it, anything else replaces it. */
const nextSecret = async (
  keyText: string,
  headers: Record<string, string> | undefined,
  current: string | null
): Promise<string | null> => {
  if (headers === undefined) {
    return current;
  }
  if (Object.keys(headers).length === 0) {
    return null;
  }
  return sealSecret(keyText, JSON.stringify({ headers }));
};

const fieldsFrom = (data: ReturnType<typeof monitorInput.parse>) => ({
  config: data.config as JsonObject,
  container: data.container,
  enabled: data.enabled,
  intervalSeconds: data.intervalSeconds,
  latencyAnomaly: data.latencyAnomaly,
  name: data.name,
  remindMinutes: data.remindMinutes,
  retries: data.retries,
  tags: data.tags,
  timeoutSeconds: data.timeoutSeconds,
  type: data.type,
});

// Push monitors wait for heartbeats, so there is nothing for an agent to run.
const agentIdsFor = (data: ReturnType<typeof monitorInput.parse>) =>
  data.type === "push" ? [] : data.agentIds;

const setChannels = async (db: Db, monitorId: string, ids: string[]) => {
  await db
    .delete(monitorChannels)
    .where(eq(monitorChannels.monitorId, monitorId));
  if (ids.length > 0) {
    await db
      .insert(monitorChannels)
      .values([...new Set(ids)].map((channelId) => ({ channelId, monitorId })));
  }
};

type MonitorRow = typeof monitors.$inferSelect;

/**
 * The one write path for monitors, shared by the dashboard and warppulse.yaml.
 * Callers check permissions; `managed` marks rows owned by the YAML file.
 */
export const saveMonitor = async (
  db: Db,
  actor: Actor,
  current: MonitorRow | null,
  data: MonitorData,
  keyText: string,
  managed: boolean
): Promise<string> => {
  await assertChannelsOwned(db, actor, data.channelIds);
  await assertAgentsOwned(db, actor, data.agentIds);
  const secret =
    data.type === "http"
      ? await nextSecret(keyText, data.secretHeaders, current?.secret ?? null)
      : null;
  const pushToken =
    data.type === "push" ? (current?.pushToken ?? newPushToken()) : null;
  const values = { ...fieldsFrom(data), managed, pushToken, secret };
  let id = current?.id;
  if (id) {
    await db.update(monitors).set(values).where(eq(monitors.id, id));
  } else {
    const [row] = await db
      .insert(monitors)
      .values({ ...values, organizationId: actor.orgId })
      .returning({ id: monitors.id });
    ({ id } = row);
  }
  await setChannels(db, id, data.channelIds);
  await setMonitorAgents(db, id, agentIdsFor(data));
  await recordAudit(
    db,
    actor,
    current ? "monitor.update" : "monitor.create",
    id,
    {
      name: data.name,
      ...(managed ? { source: "warppulse.yaml" } : {}),
    }
  );
  return id;
};

// async so permission and validation errors surface as rejections, like every other domain call.
const managedMessage = (
  m: { discoveredKey: string | null },
  verb: "edit" | "remove"
) =>
  m.discoveredKey
    ? `This monitor comes from Docker labels on container "${m.discoveredKey.split("/").pop()}"; ${verb === "edit" ? "change" : "remove"} the labels instead.`
    : `This monitor is managed by warppulse.yaml; ${verb} it there.`;

export const createMonitor = async (
  db: Db,
  actor: Actor,
  input: unknown,
  keyText: string
): Promise<string> => {
  requirePermission(actor, { monitor: ["create"] });
  return await saveMonitor(
    db,
    actor,
    null,
    monitorInput.parse(input),
    keyText,
    false
  );
};

export const updateMonitor = async (
  db: Db,
  actor: Actor,
  id: string,
  input: unknown,
  keyText: string
) => {
  requirePermission(actor, { monitor: ["update"] });
  const current = await findOwned(db, actor, id);
  if (current.managed) {
    throw new ForbiddenError(managedMessage(current, "edit"));
  }
  await saveMonitor(
    db,
    actor,
    current,
    monitorInput.parse(input),
    keyText,
    false
  );
};

export const setMonitorEnabled = async (
  db: Db,
  actor: Actor,
  id: string,
  enabled: boolean
) => {
  requirePermission(actor, { monitor: ["update"] });
  await findOwned(db, actor, id);
  await db.update(monitors).set({ enabled }).where(eq(monitors.id, id));
  await recordAudit(
    db,
    actor,
    enabled ? "monitor.resume" : "monitor.pause",
    id
  );
};

export const deleteMonitor = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { monitor: ["delete"] });
  const current = await findOwned(db, actor, id);
  if (current.managed) {
    throw new ForbiddenError(managedMessage(current, "remove"));
  }
  await db.delete(monitors).where(eq(monitors.id, id));
  await recordAudit(db, actor, "monitor.delete", id, { name: current.name });
};
