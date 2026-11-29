import { describe, expect, it } from "vitest";

import type { Db } from "@/db/client";
import { locationResults, results, rollups } from "@/db/schema";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { NotFoundError } from "./actor";
import { createMonitor } from "./monitors";
import {
  dailyStrip,
  locationSeries,
  monitorSeries,
  percentile,
  uptimeSince,
} from "./stats";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 2, 10, 12, 0);

const seed = async (db: Db) => {
  const actor = await makeActor(db);
  const id = await createMonitor(
    db,
    actor,
    { config: { url: "https://a.com" }, name: "A", type: "http" },
    "k"
  );
  return { actor, id };
};

const result = (
  monitorId: string,
  ts: number,
  ok: boolean,
  latencyMs = 100
) => ({
  latencyMs,
  monitorId,
  ok,
  ts: new Date(ts),
});

describe(percentile, () => {
  it("uses nearest-rank like the engine", () => {
    expect(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 0.5)).toBe(50);
    expect(percentile([100, 200, 300, 400], 0.95)).toBe(400);
    expect(percentile([], 0.5)).toBeNull();
  });
});

describe(monitorSeries, () => {
  it("buckets the last 24h of raw results into 15-minute points with gaps as null", async () => {
    const db = createTestDb();
    const { actor, id } = await seed(db);
    const bucketStart = NOW - HOUR; // 11:00
    await db.insert(results).values([
      result(id, bucketStart + 60_000, true, 100),
      result(id, bucketStart + 120_000, true, 300),
      result(id, bucketStart + 180_000, false, 5),
      result(id, NOW - 2 * DAY, true), // outside the range
    ]);
    const points = await monitorSeries(db, actor, id, "24h", NOW);
    expect(points).toHaveLength(96);
    const hit = points.find((p) => p.ts === bucketStart);
    expect(hit).toMatchObject({ p50: 100, p95: 300, total: 3, up: 2 });
    expect(hit?.uptime).toBeCloseTo(66.667, 2);
    expect(points[0]).toMatchObject({ p50: null, total: 0, uptime: null });
  });

  it("reads hourly and daily rollups for longer ranges", async () => {
    const db = createTestDb();
    const { actor, id } = await seed(db);
    const hour = NOW - 3 * HOUR;
    const day = NOW - (NOW % DAY) - 2 * DAY;
    await db.insert(rollups).values([
      {
        bucket: "hour",
        latencyP50: 80,
        latencyP95: 120,
        monitorId: id,
        total: 60,
        ts: new Date(hour),
        up: 59,
      },
      {
        bucket: "day",
        latencyP50: 90,
        latencyP95: 150,
        monitorId: id,
        total: 1440,
        ts: new Date(day),
        up: 1440,
      },
    ]);
    const week = await monitorSeries(db, actor, id, "7d", NOW);
    expect(week).toHaveLength(168);
    expect(week.find((p) => p.ts === hour)).toMatchObject({
      p50: 80,
      total: 60,
      up: 59,
    });
    const quarter = await monitorSeries(db, actor, id, "90d", NOW);
    expect(quarter).toHaveLength(90);
    expect(quarter.find((p) => p.ts === day)).toMatchObject({
      p95: 150,
      uptime: 100,
    });
  });

  it("refuses another organization's monitor", async () => {
    const db = createTestDb();
    const { id } = await seed(db);
    const stranger = await makeActor(db);
    await expect(
      monitorSeries(db, stranger, id, "24h", NOW)
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("uptime summaries", () => {
  it("computes uptime since a point in time per monitor", async () => {
    const db = createTestDb();
    const { id } = await seed(db);
    await db
      .insert(results)
      .values([
        result(id, NOW - HOUR, true),
        result(id, NOW - HOUR + 1, true),
        result(id, NOW - HOUR + 2, true),
        result(id, NOW - HOUR + 3, false),
      ]);
    const map = await uptimeSince(db, [id, "unknown"], NOW - DAY);
    expect(map.get(id)).toBe(75);
    expect(map.has("unknown")).toBe(false);
  });

  it("builds a 90-day strip from daily rollups plus today's raw results", async () => {
    const db = createTestDb();
    const { id } = await seed(db);
    const today = NOW - (NOW % DAY);
    await db.insert(rollups).values({
      bucket: "day",
      latencyP50: 80,
      monitorId: id,
      total: 10,
      ts: new Date(today - DAY),
      up: 9,
    });
    await db
      .insert(results)
      .values([
        result(id, today + HOUR, true),
        result(id, today + 2 * HOUR, false),
      ]);
    const strip = (await dailyStrip(db, [id], 90, NOW)).get(id) ?? [];
    expect(strip).toHaveLength(90);
    expect(strip.at(-1)).toMatchObject({
      latencyMs: 100,
      total: 2,
      ts: today,
      up: 1,
      uptime: 50,
    });
    expect(strip.at(-2)).toMatchObject({
      latencyMs: 80,
      ts: today - DAY,
      uptime: 90,
    });
    expect(strip[0]).toStrictEqual({
      latencyMs: null,
      total: 0,
      ts: today - 89 * DAY,
      up: 0,
      uptime: null,
    });
  });
});

describe(locationSeries, () => {
  it("gives each agent location its own p50 line and p50/p95/uptime summary", async () => {
    const db = createTestDb();
    const { actor, id } = await seed(db);
    const t = NOW - HOUR;
    const row = (
      location: string,
      ts: number,
      ok: boolean,
      latencyMs: number
    ) => ({
      latencyMs,
      location,
      monitorId: id,
      ok,
      ts: new Date(ts),
    });
    await db.insert(locationResults).values([
      row("eu", t + 60_000, true, 100),
      row("eu", t + 120_000, true, 300),
      row("us", t + 60_000, true, 400),
      row("us", t + 120_000, false, 900),
      row("eu", NOW - 3 * DAY, true, 5), // outside 24h
    ]);
    const out = await locationSeries(db, actor, id, "24h", NOW);
    expect(out.locations).toStrictEqual(["eu", "us"]);
    const point = out.points.find((p) => p.ts === t);
    expect(point).toMatchObject({ eu: 100, us: 400 });
    expect(out.summary).toStrictEqual([
      { location: "eu", p50: 100, p95: 300, uptime: 100 },
      { location: "us", p50: 400, p95: 400, uptime: 50 }, // latency counts successful checks only, like the main chart
    ]);
  });

  it("is empty for monitors checked from the engine, and scoped to the org", async () => {
    const db = createTestDb();
    const { actor, id } = await seed(db);
    const other = await makeActor(db);
    await expect(
      locationSeries(db, actor, id, "7d", NOW)
    ).resolves.toMatchObject({
      locations: [],
      summary: [],
    });
    await expect(locationSeries(db, other, id, "7d", NOW)).rejects.toThrow(
      NotFoundError
    );
  });
});
