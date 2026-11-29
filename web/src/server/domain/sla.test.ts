import { describe, expect, it } from "vitest";

import { incidents, rollups } from "@/db/schema";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { createMonitor } from "./monitors";
import { slaReport } from "./sla";

const DAY = 86_400_000;
const NOV = Date.UTC(2026, 10, 1);

describe(slaReport, () => {
  it("summarises one month per monitor and counts incidents per month", async () => {
    const db = createTestDb();
    const client = await makeActor(db, "owner");
    const viewer = await makeActor(db, "client", client.orgId);
    const id = await createMonitor(
      db,
      client,
      { config: { url: "https://a.com" }, name: "API", type: "http" },
      "k"
    );
    await db.insert(rollups).values([
      {
        bucket: "day",
        latencyP50: 80,
        latencyP95: 100,
        monitorId: id,
        total: 1000,
        ts: new Date(NOV),
        up: 1000,
      },
      {
        bucket: "day",
        latencyP50: 90,
        latencyP95: 300,
        monitorId: id,
        total: 1000,
        ts: new Date(NOV + DAY),
        up: 990,
      },
      {
        bucket: "day",
        latencyP50: 90,
        latencyP95: 999,
        monitorId: id,
        total: 1000,
        ts: new Date(NOV - DAY),
        up: 0,
      }, // October
    ]);
    await db.insert(incidents).values([
      // 30 minutes down inside November
      {
        monitorId: id,
        organizationId: client.orgId,
        resolvedAt: new Date(NOV + DAY + 30 * 60_000),
        startedAt: new Date(NOV + DAY),
        status: "resolved",
        title: "x",
      },
      // October incident
      {
        monitorId: id,
        organizationId: client.orgId,
        resolvedAt: new Date(NOV - DAY + 60_000),
        startedAt: new Date(NOV - DAY),
        status: "resolved",
        title: "y",
      },
    ]);

    // Clients can read their own SLA report.
    const report = await slaReport(
      db,
      viewer,
      "2026-11",
      Date.UTC(2026, 11, 2)
    );
    expect(report.monitors).toStrictEqual([
      {
        downtimeMinutes: 30,
        id,
        incidents: 1,
        name: "API",
        p95: 300,
        uptime: 99.5,
      },
    ]);
    expect(report.overallUptime).toBe(99.5);
    const nov = report.incidentsByMonth.find((m) => m.month === "2026-11");
    const oct = report.incidentsByMonth.find((m) => m.month === "2026-10");
    expect([nov?.count, oct?.count]).toStrictEqual([1, 1]);
    expect(report.incidentsByMonth).toHaveLength(12);
  });

  it("rejects malformed months", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    await expect(slaReport(db, owner, "2026-13")).rejects.toThrow("month");
  });
});
