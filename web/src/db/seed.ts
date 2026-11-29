// Demo data for local development: `bun run db:seed`, `bun run db:seed --clear`.
// Every row id starts with "demo-", and nothing else is ever touched.
import { eq, like } from "drizzle-orm";

import { appBaseUrl } from "@/server/env";

import { organization, member } from "./auth-schema";
import type { Db } from "./client";
import {
  agents,
  auditLog,
  incidents,
  incidentUpdates,
  locationResults,
  maintenanceWindows,
  monitors,
  monitorState,
  notificationChannels,
  results,
  rollups,
  statusPageComponents,
  statusPages,
} from "./schema";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const STEP_MINUTES = 2;
const CHUNK = 500;

const LOCATIONS = [
  { factor: 1, location: "eu-west" },
  { factor: 1.6, location: "us-east" },
  { factor: 2.3, location: "ap-south" },
];

// `.example` is reserved, so a running engine never probes somebody's real host.
// `down` lists outages as [from, to) minutes ago; `badDay` fails one day in every N.
const MONITORS = [
  {
    badDay: 17,
    base: 120,
    config: { method: "GET", url: "https://api.acme.example/health" },
    down: [
      [300, 330],
      [900, 906],
    ],
    group: "Core",
    id: "demo-api",
    name: "Acme API",
    status: "up",
    type: "http",
  },
  {
    badDay: 0,
    base: 80,
    config: { method: "GET", url: "https://acme.example" },
    down: [],
    group: "Core",
    id: "demo-site",
    name: "Marketing site",
    status: "up",
    type: "http",
  },
  {
    badDay: 9,
    base: 40,
    config: { host: "billing.acme.example", port: 5432 },
    down: [[0, 180]],
    group: "Billing",
    id: "demo-billing",
    name: "Billing worker",
    status: "down",
    type: "tcp",
  },
  {
    badDay: 6,
    base: 340,
    config: { method: "GET", url: "https://search.acme.example" },
    down: [
      [20, 26],
      [400, 420],
    ],
    group: "Search",
    id: "demo-search",
    name: "Search cluster",
    status: "degraded",
    type: "http",
  },
] as const;

/** Removes everything a previous seed created; history goes with its monitors. */
export const clearDemo = (db: Db) => {
  db.transaction((tx) => {
    for (const table of [
      incidents,
      maintenanceWindows,
      notificationChannels,
      agents,
      statusPages,
      auditLog,
      monitors,
    ]) {
      tx.delete(table).where(like(table.id, "demo-%")).run();
    }
  });
};

const wave = (base: number, minutesAgo: number) => {
  const spike = Math.random() < 0.03 ? 2.5 : 1;
  const noise = 0.9 + Math.random() * 0.25;
  return Math.round(
    base * (1 + 0.25 * Math.sin(minutesAgo / 90)) * noise * spike
  );
};

const history = (m: (typeof MONITORS)[number], now: number) => {
  const checks: (typeof results.$inferInsert)[] = [];
  const located: (typeof locationResults.$inferInsert)[] = [];
  const buckets: (typeof rollups.$inferInsert)[] = [];
  for (let ago = 0; ago < DAY / MINUTE; ago += STEP_MINUTES) {
    const ok = !m.down.some(([from, to]) => ago >= from && ago < to);
    const ts = new Date(now - ago * MINUTE);
    const latencyMs = ok ? wave(m.base, ago) : null;
    const message = ok ? "ok" : "timeout";
    checks.push({ latencyMs, message, monitorId: m.id, ok, ts });
    if (m.id === "demo-api") {
      for (const { factor, location } of LOCATIONS) {
        located.push({
          latencyMs: latencyMs && Math.round(latencyMs * factor),
          location,
          monitorId: m.id,
          ok,
          ts,
        });
      }
    }
  }
  const bucketRow = (
    bucket: "day" | "hour",
    size: number,
    back: number,
    bad: boolean
  ) => {
    const total = size / MINUTE;
    const latencyP50 = wave(m.base, back * 60);
    buckets.push({
      bucket,
      latencyP50,
      latencyP95: Math.round(latencyP50 * (1.4 + Math.random())),
      monitorId: m.id,
      total,
      ts: new Date((Math.floor(now / size) - back) * size),
      up: bad ? Math.round(total * 0.94) : total,
    });
  };
  for (let h = 1; h <= 168; h += 1) {
    bucketRow("hour", HOUR, h, m.badDay > 0 && h % (m.badDay * 5) === 0);
  }
  for (let d = 1; d <= 90; d += 1) {
    bucketRow("day", DAY, d, m.badDay > 0 && d % m.badDay === 0);
  }
  return { buckets, checks, located };
};

const chunks = <T>(rows: T[]) =>
  Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) =>
    rows.slice(i * CHUNK, (i + 1) * CHUNK)
  );

/** Replaces the demo data of one workspace. All or nothing. */
export const seedDemo = (
  db: Db,
  { orgId, userId }: { orgId: string; userId: string },
  now = Date.now()
) => {
  const at = (hoursAgo: number) => new Date(now - hoursAgo * HOUR);
  const organizationId = orgId;
  db.transaction((tx) => {
    clearDemo(tx as unknown as Db);
    for (const m of MONITORS) {
      const { base, config, id, name, status, type } = m;
      tx.insert(monitors)
        .values({ config, id, name, organizationId, type })
        .run();
      tx.insert(monitorState)
        .values({
          lastCheckedAt: new Date(now),
          lastLatencyMs: status === "down" ? null : base,
          lastMessage: status === "down" ? "connection refused" : "200 OK",
          monitorId: id,
          since: at(3),
          status,
        })
        .run();
      const { buckets, checks, located } = history(m, now);
      for (const rows of chunks(checks)) {
        tx.insert(results).values(rows).run();
      }
      for (const rows of chunks(located)) {
        tx.insert(locationResults).values(rows).run();
      }
      for (const rows of chunks(buckets)) {
        tx.insert(rollups).values(rows).run();
      }
    }
    tx.insert(incidents)
      .values([
        {
          id: "demo-i1",
          monitorId: "demo-billing",
          organizationId,
          startedAt: at(3),
          title: "Billing worker is down",
        },
        {
          acknowledgedAt: at(4),
          acknowledgedBy: userId,
          id: "demo-i2",
          monitorId: "demo-search",
          organizationId,
          startedAt: at(5),
          status: "acknowledged",
          title: "Search cluster is slow",
        },
        {
          id: "demo-i3",
          monitorId: "demo-api",
          organizationId,
          resolvedAt: at(29),
          startedAt: at(30),
          status: "resolved",
          title: "Acme API is down",
        },
      ])
      .run();
    const update = (
      id: string,
      incidentId: string,
      status: "acknowledged" | "open" | "resolved",
      message: string,
      hoursAgo: number,
      authorId?: string
    ) =>
      tx
        .insert(incidentUpdates)
        .values({
          authorId,
          createdAt: at(hoursAgo),
          id,
          incidentId,
          message,
          source: authorId ? "manual" : "auto",
          status,
          // Already announced, so a running engine does not notify anyone.
          subscribersNotifiedAt: at(hoursAgo),
        })
        .run();
    update("demo-u1", "demo-i1", "open", "connection refused on :5432", 3);
    update("demo-u2", "demo-i2", "open", "p95 over 800 ms for 10 minutes", 5);
    update(
      "demo-u3",
      "demo-i2",
      "acknowledged",
      "A reindex is eating the CPU.\nThrottling it now.",
      4,
      userId
    );
    update("demo-u4", "demo-i3", "open", "timeout", 30);
    update("demo-u5", "demo-i3", "resolved", "200 OK", 29);
    // No tags and no secret: these never receive or send a real alert.
    tx.insert(notificationChannels)
      .values([
        {
          config: { chatId: "-100123" },
          escalateAfterMinutes: 15,
          id: "demo-c1",
          name: "On-call Telegram",
          organizationId,
          type: "telegram",
        },
        {
          id: "demo-c2",
          name: "Ops Discord",
          organizationId,
          type: "discord",
        },
      ])
      .run();
    tx.insert(agents)
      .values([
        {
          id: "demo-a1",
          lastSeenAt: new Date(now),
          location: "eu-west",
          name: "Frankfurt VPS",
          organizationId,
          tokenHash: "demo-a1",
        },
        {
          id: "demo-a2",
          lastSeenAt: at(50),
          location: "ap-south",
          name: "Mumbai box",
          organizationId,
          tokenHash: "demo-a2",
        },
      ])
      .run();
    tx.insert(maintenanceWindows)
      .values({
        endsAt: at(-1),
        id: "demo-w1",
        monitorIds: ["demo-site"],
        organizationId,
        startsAt: at(1),
        title: "Database upgrade",
      })
      .run();
    tx.insert(statusPages)
      .values({
        description: "Live status of Acme's API and dashboard.",
        id: "demo-s1",
        organizationId,
        slug: "demo-status",
        title: "Acme",
      })
      .run();
    tx.insert(statusPageComponents)
      .values(
        MONITORS.map((m, position) => ({
          groupName: m.group,
          id: `demo-sc-${m.id}`,
          monitorId: m.id,
          position,
          statusPageId: "demo-s1",
        }))
      )
      .run();
    tx.insert(auditLog)
      .values(
        ["monitor.create", "channel.update", "incident.ack"].map(
          (action, i) => ({
            action,
            actorId: userId,
            createdAt: at(i),
            id: `demo-l${i}`,
            meta: { name: "Acme API", tags: ["prod"] },
            organizationId,
          })
        )
      )
      .run();
  });
};

const main = async () => {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to write demo data in production.");
  }
  // Loaded here, not at the top: importing it opens the database and migrates it.
  const { db } = await import("./index");
  if (process.argv.includes("--clear")) {
    clearDemo(db);
    console.info("Demo data removed.");
    return;
  }
  const [org] = await db
    .select({
      name: organization.name,
      orgId: organization.id,
      userId: member.userId,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .orderBy(organization.createdAt)
    .limit(1);
  if (!org) {
    throw new Error(
      `No workspace yet. Open ${appBaseUrl()}/setup first, then run this again.`
    );
  }
  seedDemo(db, org);
  console.info(
    `Seeded "${org.name}". Public page: ${appBaseUrl()}/status/demo-status`
  );
};

if (import.meta.main) {
  await main();
}
