// warppulse.yaml: monitors as code. Plan compares the file with the workspace; apply
// writes it through saveMonitor and marks those monitors `managed`. Monitors created
// in the dashboard are never changed or deleted unless the file names them.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import {
  agents,
  monitorAgents,
  monitorChannels,
  monitors,
  notificationChannels,
} from "@/db/schema";
import { monitorInput } from "@/lib/monitor-schema";
import type { MonitorData } from "@/lib/monitor-schema";
import { openSecret } from "@/lib/secrets";

import { requirePermission } from "./actor";
import type { Actor } from "./actor";
import { recordAudit } from "./audit";
import { saveMonitor } from "./monitors";

export interface ConfigPlan {
  create: string[];
  delete: string[];
  unchanged: string[];
  update: string[];
}

const fileSchema = z.object({
  monitors: z.array(z.record(z.string(), z.unknown())).default([]),
  version: z.literal(1, { error: "version must be 1" }),
});

const nameList = z.array(z.string()).default([]);

interface OrgRefs {
  agentsByLocation: Map<string, string[]>;
  channelIdByName: Map<string, string>;
  channelNameById: Map<string, string>;
  locationByAgentId: Map<string, string>;
}

const loadRefs = async (db: Db, orgId: string): Promise<OrgRefs> => {
  const [channels, agentRows] = await Promise.all([
    db
      .select({ id: notificationChannels.id, name: notificationChannels.name })
      .from(notificationChannels)
      .where(eq(notificationChannels.organizationId, orgId)),
    db
      .select({ id: agents.id, location: agents.location })
      .from(agents)
      .where(eq(agents.organizationId, orgId)),
  ]);
  const agentsByLocation = new Map<string, string[]>();
  for (const a of agentRows) {
    agentsByLocation.set(a.location, [
      ...(agentsByLocation.get(a.location) ?? []),
      a.id,
    ]);
  }
  return {
    agentsByLocation,
    channelIdByName: new Map(channels.map((c) => [c.name, c.id])),
    channelNameById: new Map(channels.map((c) => [c.id, c.name])),
    locationByAgentId: new Map(agentRows.map((a) => [a.id, a.location])),
  };
};

const parseFile = (text: string) => {
  let raw: unknown;
  try {
    raw = Bun.YAML.parse(text);
  } catch (error) {
    throw new Error(`Invalid YAML: ${(error as Error).message}`, {
      cause: error,
    });
  }
  const file = fileSchema.safeParse(raw);
  if (!file.success) {
    throw new Error(file.error.issues.map((i) => i.message).join("; "));
  }
  return file.data;
};

/** Turns one YAML entry (names for channels/locations) into validated monitor data. */
const toMonitorData = (entry: Record<string, unknown>, refs: OrgRefs) => {
  const { channels, locations, ...rest } = entry;
  const label = typeof rest.name === "string" ? rest.name : "(unnamed)";
  const channelIds = nameList.parse(channels).map((n) => {
    const id = refs.channelIdByName.get(n);
    if (!id) {
      throw new Error(`${label}: unknown channel "${n}"`);
    }
    return id;
  });
  const agentIds = nameList.parse(locations).flatMap((loc) => {
    const ids = refs.agentsByLocation.get(loc);
    if (!ids) {
      throw new Error(`${label}: no agent at location "${loc}"`);
    }
    return ids;
  });
  const parsed = monitorInput.safeParse({ ...rest, agentIds, channelIds });
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join(".")} ${i.message}`.trim())
      .join("; ");
    throw new Error(`${label}: ${detail}`);
  }
  return parsed.data;
};

type MonitorRow = typeof monitors.$inferSelect;

interface Existing {
  agentIds: string[];
  channelIds: string[];
  row: MonitorRow;
}

const loadExisting = async (db: Db, orgId: string) => {
  const rows = await db
    .select()
    .from(monitors)
    // Monitors from Docker labels belong to the discovery loop, never to the YAML file.
    .where(
      and(eq(monitors.organizationId, orgId), isNull(monitors.discoveredKey))
    );
  const ids = rows.map((r) => r.id);
  const [channelLinks, agentLinks] = ids.length
    ? await Promise.all([
        db
          .select()
          .from(monitorChannels)
          .where(inArray(monitorChannels.monitorId, ids)),
        db
          .select()
          .from(monitorAgents)
          .where(inArray(monitorAgents.monitorId, ids)),
      ])
    : [[], []];
  return rows.map((row): Existing => ({
    agentIds: agentLinks
      .filter((l) => l.monitorId === row.id)
      .map((l) => l.agentId),
    channelIds: channelLinks
      .filter((l) => l.monitorId === row.id)
      .map((l) => l.channelId),
    row,
  }));
};

const comparable = (d: MonitorData) =>
  JSON.stringify({
    ...d,
    agentIds: d.agentIds.toSorted(),
    channelIds: d.channelIds.toSorted(),
    secretHeaders: undefined,
  });

const existingData = (e: Existing) =>
  monitorInput.parse({
    agentIds: e.agentIds,
    channelIds: e.channelIds,
    config: e.row.config,
    container: e.row.container,
    enabled: e.row.enabled,
    intervalSeconds: e.row.intervalSeconds,
    latencyAnomaly: e.row.latencyAnomaly,
    name: e.row.name,
    remindMinutes: e.row.remindMinutes,
    retries: e.row.retries,
    tags: e.row.tags,
    timeoutSeconds: e.row.timeoutSeconds,
    type: e.row.type,
  });

const secretChanged = async (
  keyText: string | undefined,
  wanted: MonitorData,
  stored: string | null
) => {
  if (wanted.type !== "http" || wanted.secretHeaders === undefined) {
    return false; // omitted in the file = keep whatever is stored
  }
  if (!(keyText && stored)) {
    return Object.keys(wanted.secretHeaders).length > 0 || stored !== null;
  }
  const { headers } = JSON.parse(await openSecret(keyText, stored));
  return JSON.stringify(headers) !== JSON.stringify(wanted.secretHeaders);
};

interface Step {
  current: Existing | undefined;
  data: MonitorData;
}

const diff = async (db: Db, actor: Actor, text: string, keyText?: string) => {
  const file = parseFile(text);
  const [refs, existing] = await Promise.all([
    loadRefs(db, actor.orgId),
    loadExisting(db, actor.orgId),
  ]);
  const wanted = file.monitors.map((m) => toMonitorData(m, refs));
  const seen = new Set<string>();
  for (const w of wanted) {
    if (seen.has(w.name)) {
      throw new Error(`duplicate monitor name "${w.name}"`);
    }
    seen.add(w.name);
  }

  const byName = new Map(existing.map((e) => [e.row.name, e]));
  const plan: ConfigPlan = {
    create: [],
    delete: [],
    unchanged: [],
    update: [],
  };
  const steps: Step[] = [];
  for (const data of wanted) {
    const current = byName.get(data.name);
    const same =
      current?.row.managed &&
      comparable(existingData(current)) === comparable(data) &&
      !(await secretChanged(keyText, data, current.row.secret));
    if (!current) {
      plan.create.push(data.name);
      steps.push({ current, data });
    } else if (same) {
      plan.unchanged.push(data.name);
    } else {
      plan.update.push(data.name);
      steps.push({ current, data });
    }
  }
  const doomed = existing.filter((e) => e.row.managed && !seen.has(e.row.name));
  plan.delete = doomed.map((e) => e.row.name);
  return { doomed, plan, refs, steps };
};

export const planConfig = async (db: Db, actor: Actor, text: string) => {
  requirePermission(actor, { monitor: ["read"] });
  const { plan } = await diff(db, actor, text);
  return plan;
};

export const applyConfig = async (
  db: Db,
  actor: Actor,
  text: string,
  keyText: string
): Promise<ConfigPlan> => {
  requirePermission(actor, { monitor: ["create", "update", "delete"] });
  const { doomed, plan, steps } = await diff(db, actor, text, keyText);
  for (const step of steps) {
    await saveMonitor(
      db,
      actor,
      step.current?.row ?? null,
      step.data,
      keyText,
      true
    );
  }
  if (doomed.length > 0) {
    await db.delete(monitors).where(
      and(
        eq(monitors.organizationId, actor.orgId),
        inArray(
          monitors.id,
          doomed.map((e) => e.row.id)
        )
      )
    );
    for (const e of doomed) {
      await recordAudit(db, actor, "monitor.delete", e.row.id, {
        name: e.row.name,
        source: "warppulse.yaml",
      });
    }
  }
  return plan;
};

/** The workspace's monitors as warppulse.yaml. Secret headers are never exported. */
export const exportConfig = async (db: Db, actor: Actor) => {
  requirePermission(actor, { monitor: ["read"] });
  const [refs, existing] = await Promise.all([
    loadRefs(db, actor.orgId),
    loadExisting(db, actor.orgId),
  ]);
  const out = existing
    .toSorted((a, b) => a.row.name.localeCompare(b.row.name))
    .map((e) => {
      const { agentIds, channelIds, ...d } = existingData(e);
      const locations = [
        ...new Set(agentIds.map((id) => refs.locationByAgentId.get(id))),
      ];
      return {
        ...d,
        channels: channelIds.map((id) => refs.channelNameById.get(id)),
        locations,
      };
    });
  return `# warppulse.yaml: apply with \`warppulse apply -f warppulse.yaml\`.\n# Secret headers are not exported; add them back as secretHeaders.\n${Bun.YAML.stringify({ monitors: out, version: 1 }, null, 2)}\n`;
};
