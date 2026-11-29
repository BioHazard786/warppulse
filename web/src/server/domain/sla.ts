// Monthly SLA report for one workspace (one agency client): uptime, downtime, incidents
// and p95 latency per monitor, from daily rollups and incidents.
import { and, eq, gte, inArray, isNotNull, lt } from "drizzle-orm";

import type { Db } from "@/db/client";
import { incidents, monitors, rollups } from "@/db/schema";

import { requirePermission } from "./actor";
import type { Actor } from "./actor";

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/u;
const MONTHS_OF_HISTORY = 12;

const monthStart = (year: number, monthIndex: number) =>
  Date.UTC(year, monthIndex, 1);
const monthKey = (ms: number) => new Date(ms).toISOString().slice(0, 7);

const round2 = (n: number) => Math.round(n * 100) / 100;

export const slaReport = async (
  db: Db,
  actor: Actor,
  month: string,
  now = Date.now()
) => {
  requirePermission(actor, { monitor: ["read"] });
  const match = MONTH.exec(month);
  if (!match) {
    throw new Error("month must look like 2026-11");
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const from = monthStart(year, monthIndex);
  const to = monthStart(year, monthIndex + 1);

  const mons = await db
    .select({ id: monitors.id, name: monitors.name })
    .from(monitors)
    .where(eq(monitors.organizationId, actor.orgId));
  const ids = mons.map((m) => m.id);
  const historyFrom = monthStart(year, monthIndex - (MONTHS_OF_HISTORY - 1));
  const [days, incs] = ids.length
    ? await Promise.all([
        db
          .select()
          .from(rollups)
          .where(
            and(
              inArray(rollups.monitorId, ids),
              eq(rollups.bucket, "day"),
              gte(rollups.ts, new Date(from)),
              lt(rollups.ts, new Date(to))
            )
          ),
        db
          .select()
          .from(incidents)
          .where(
            and(
              eq(incidents.organizationId, actor.orgId),
              isNotNull(incidents.monitorId),
              gte(incidents.startedAt, new Date(historyFrom)),
              lt(incidents.startedAt, new Date(to))
            )
          ),
      ])
    : [[], []];

  const rows = mons
    .map((m) => {
      const own = days.filter((d) => d.monitorId === m.id);
      const up = own.reduce((s, d) => s + d.up, 0);
      const total = own.reduce((s, d) => s + d.total, 0);
      const p95s = own
        .map((d) => d.latencyP95)
        .filter((v): v is number => v !== null)
        .toSorted((a, b) => a - b);
      const monthIncidents = incs.filter(
        (i) => i.monitorId === m.id && i.startedAt.getTime() >= from
      );
      const downtimeMs = monthIncidents.reduce((s, i) => {
        const end = Math.min(i.resolvedAt?.getTime() ?? now, to);
        return s + Math.max(0, end - Math.max(i.startedAt.getTime(), from));
      }, 0);
      return {
        downtimeMinutes: Math.round(downtimeMs / 60_000),
        id: m.id,
        incidents: monthIncidents.length,
        name: m.name,
        p95: p95s.length ? p95s[Math.floor(p95s.length / 2)] : null,
        uptime: total ? round2((up / total) * 100) : null,
      };
    })
    .toSorted((a, b) => a.name.localeCompare(b.name));

  const up = days.reduce((s, d) => s + d.up, 0);
  const total = days.reduce((s, d) => s + d.total, 0);
  const incidentsByMonth = Array.from({ length: MONTHS_OF_HISTORY }, (_, i) => {
    const key = monthKey(
      monthStart(year, monthIndex - (MONTHS_OF_HISTORY - 1) + i)
    );
    return {
      count: incs.filter((inc) => monthKey(inc.startedAt.getTime()) === key)
        .length,
      month: key,
    };
  });
  return {
    incidentsByMonth,
    monitors: rows,
    month,
    overallUptime: total ? round2((up / total) * 100) : null,
  };
};

export type SlaReport = Awaited<ReturnType<typeof slaReport>>;
