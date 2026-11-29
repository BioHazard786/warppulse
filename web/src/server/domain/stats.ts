import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";

import type { Db } from "@/db/client";
import { locationResults, monitors, results, rollups } from "@/db/schema";

import { NotFoundError, requirePermission } from "./actor";
import type { Actor } from "./actor";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const RANGES = {
  "24h": { bucket: 15 * MINUTE, points: 96, source: "raw" },
  "30d": { bucket: DAY, points: 30, source: "day" },
  "7d": { bucket: HOUR, points: 168, source: "hour" },
  "90d": { bucket: DAY, points: 90, source: "day" },
} as const;
export type Range = keyof typeof RANGES;

export interface SeriesPoint {
  p50: number | null;
  p95: number | null;
  total: number;
  ts: number;
  up: number;
  uptime: number | null;
}

/** Nearest-rank percentile, identical to engine/internal/engine.percentile. */
export const percentile = (xs: number[], p: number): number | null => {
  if (xs.length === 0) {
    return null;
  }
  const sorted = xs.toSorted((a, b) => a - b);
  return sorted[Math.max(Math.ceil(p * sorted.length) - 1, 0)];
};

const pct = (up: number, total: number) =>
  total === 0 ? null : (up / total) * 100;

const emptySeries = (
  start: number,
  bucket: number,
  points: number
): SeriesPoint[] =>
  Array.from({ length: points }, (_, i) => ({
    p50: null,
    p95: null,
    total: 0,
    ts: start + i * bucket,
    up: 0,
    uptime: null,
  }));

const rawSeries = async (
  db: Db,
  monitorId: string,
  start: number,
  bucket: number,
  points: number
) => {
  const series = emptySeries(start, bucket, points);
  const rows = await db
    .select({ latencyMs: results.latencyMs, ok: results.ok, ts: results.ts })
    .from(results)
    .where(
      and(eq(results.monitorId, monitorId), gte(results.ts, new Date(start)))
    );
  const latencies = series.map((): number[] => []);
  for (const r of rows) {
    const i = Math.floor((r.ts.getTime() - start) / bucket);
    const point = series[i];
    if (!point) {
      continue;
    }
    point.total += 1;
    if (r.ok) {
      point.up += 1;
      latencies[i].push(r.latencyMs ?? 0);
    }
  }
  return series.map((p, i) => ({
    ...p,
    p50: percentile(latencies[i], 0.5),
    p95: percentile(latencies[i], 0.95),
    uptime: pct(p.up, p.total),
  }));
};

const rollupSeries = async (
  db: Db,
  monitorId: string,
  bucketName: "hour" | "day",
  start: number,
  bucket: number,
  points: number
) => {
  const series = emptySeries(start, bucket, points);
  const rows = await db
    .select()
    .from(rollups)
    .where(
      and(
        eq(rollups.monitorId, monitorId),
        eq(rollups.bucket, bucketName),
        gte(rollups.ts, new Date(start))
      )
    );
  for (const r of rows) {
    const point = series[Math.floor((r.ts.getTime() - start) / bucket)];
    if (point) {
      Object.assign(point, {
        p50: r.latencyP50,
        p95: r.latencyP95,
        total: r.total,
        up: r.up,
        uptime: pct(r.up, r.total),
      });
    }
  }
  return series;
};

/** Chart data for one monitor; the newest bucket is the one containing `now`. */
export const monitorSeries = async (
  db: Db,
  actor: Actor,
  monitorId: string,
  range: Range,
  now = Date.now()
) => {
  requirePermission(actor, { monitor: ["read"] });
  const [owned] = await db
    .select({ id: monitors.id })
    .from(monitors)
    .where(
      and(eq(monitors.id, monitorId), eq(monitors.organizationId, actor.orgId))
    );
  if (!owned) {
    throw new NotFoundError("Monitor not found.");
  }
  const { bucket, points, source } = RANGES[range];
  const start = now - (now % bucket) - (points - 1) * bucket;
  return source === "raw"
    ? rawSeries(db, monitorId, start, bucket, points)
    : rollupSeries(db, monitorId, source, start, bucket, points);
};

/**
 * Per-location latency for monitors checked from agents: one p50 line per location,
 * plus p50/p95/uptime per location over the range. Raw data only, so it reaches back
 * as far as the raw-result retention.
 */
export const locationSeries = async (
  db: Db,
  actor: Actor,
  monitorId: string,
  range: Range,
  now = Date.now()
) => {
  requirePermission(actor, { monitor: ["read"] });
  const [owned] = await db
    .select({ id: monitors.id })
    .from(monitors)
    .where(
      and(eq(monitors.id, monitorId), eq(monitors.organizationId, actor.orgId))
    );
  if (!owned) {
    throw new NotFoundError("Monitor not found.");
  }
  const { bucket, points } = RANGES[range];
  const start = now - (now % bucket) - (points - 1) * bucket;
  const rows = await db
    .select({
      latencyMs: locationResults.latencyMs,
      location: locationResults.location,
      ok: locationResults.ok,
      ts: locationResults.ts,
    })
    .from(locationResults)
    .where(
      and(
        eq(locationResults.monitorId, monitorId),
        gte(locationResults.ts, new Date(start))
      )
    );
  const locations = [...new Set(rows.map((r) => r.location))].toSorted();
  const perBucket = Array.from(
    { length: points },
    () => new Map<string, number[]>()
  );
  const totals = new Map(
    locations.map((l) => [l, { latencies: [] as number[], total: 0, up: 0 }])
  );
  for (const r of rows) {
    const t = totals.get(r.location);
    const slot = perBucket[Math.floor((r.ts.getTime() - start) / bucket)];
    if (!(t && slot)) {
      continue;
    }
    t.total += 1;
    if (r.ok) {
      t.up += 1;
      t.latencies.push(r.latencyMs ?? 0);
      const bucketLatencies = slot.get(r.location) ?? [];
      bucketLatencies.push(r.latencyMs ?? 0);
      slot.set(r.location, bucketLatencies);
    }
  }
  return {
    locations,
    points: perBucket.map((slot, i) => ({
      ts: start + i * bucket,
      ...Object.fromEntries(
        locations.map((l) => [l, percentile(slot.get(l) ?? [], 0.5)])
      ),
    })),
    summary: locations.map((location) => {
      const t = totals.get(location) ?? {
        latencies: [],
        total: 0,
        up: 0,
      };
      return {
        location,
        p50: percentile(t.latencies, 0.5),
        p95: percentile(t.latencies, 0.95),
        uptime: pct(t.up, t.total),
      };
    }),
  };
};

/** Uptime % per monitor from raw results since `since` (unix ms). Callers must pass monitors they may see. */
export const uptimeSince = async (
  db: Db,
  monitorIds: string[],
  since: number
) => {
  const out = new Map<string, number>();
  if (monitorIds.length === 0) {
    return out;
  }
  const rows = await db
    .select({
      id: results.monitorId,
      total: sql<number>`count(*)`,
      up: sql<number>`sum(${results.ok})`,
    })
    .from(results)
    .where(
      and(
        inArray(results.monitorId, monitorIds),
        gte(results.ts, new Date(since))
      )
    )
    .groupBy(results.monitorId);
  for (const r of rows) {
    out.set(r.id, (r.up / r.total) * 100);
  }
  return out;
};

export interface StripDay {
  latencyMs: number | null;
  total: number;
  ts: number;
  up: number;
  uptime: number | null;
}

/** Daily uptime for the last `days` days (oldest first): rollups for past days, raw results for today. */
export const dailyStrip = async (
  db: Db,
  monitorIds: string[],
  days: number,
  now = Date.now()
) => {
  const today = now - (now % DAY);
  const start = today - (days - 1) * DAY;
  const out = new Map<string, StripDay[]>(
    monitorIds.map((id) => [
      id,
      Array.from({ length: days }, (_, i) => ({
        latencyMs: null,
        total: 0,
        ts: start + i * DAY,
        up: 0,
        uptime: null,
      })),
    ])
  );
  if (monitorIds.length === 0) {
    return out;
  }
  const past = await db
    .select()
    .from(rollups)
    .where(
      and(
        inArray(rollups.monitorId, monitorIds),
        eq(rollups.bucket, "day"),
        gte(rollups.ts, new Date(start)),
        lt(rollups.ts, new Date(today))
      )
    );
  for (const r of past) {
    const day = out.get(r.monitorId)?.[(r.ts.getTime() - start) / DAY];
    if (day) {
      day.latencyMs = r.latencyP50;
      day.total = r.total;
      day.up = r.up;
      day.uptime = pct(r.up, r.total);
    }
  }
  // shortcut: today's latency is a mean (SQLite has no percentile), past days are p50 rollups.
  const todays = await db
    .select({
      id: results.monitorId,
      latencyMs: sql<
        number | null
      >`avg(case when ${results.ok} then ${results.latencyMs} end)`,
      total: sql<number>`count(*)`,
      up: sql<number>`sum(${results.ok})`,
    })
    .from(results)
    .where(
      and(
        inArray(results.monitorId, monitorIds),
        gte(results.ts, new Date(today))
      )
    )
    .groupBy(results.monitorId);
  for (const { id, ...r } of todays) {
    const strip = out.get(id);
    if (strip) {
      Object.assign(strip[days - 1], { ...r, uptime: pct(r.up, r.total) });
    }
  }
  return out;
};
