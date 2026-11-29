// Warppulse tables. Drizzle owns the schema; the Go engine reads and writes the same
// columns with raw SQL, so renaming anything here means updating engine/internal/store.
// Timestamps are unix milliseconds everywhere (integer), JSON lives in text columns.
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { organization, user } from "./auth-schema";

/** JSON stored in text columns; typed so server functions can serialise it. */
export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [key: string]: Json };
export type JsonObject = Record<string, Json>;

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const nowMs = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" }).default(nowMs).notNull();

const orgId = () =>
  text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

export const MONITOR_TYPES = [
  "http",
  "tcp",
  "ping",
  "dns",
  "tls",
  "domain",
  "push",
  "smtp",
  "imap",
  "postgres",
  "mysql",
  "redis",
  "grpc",
  "websocket",
] as const;
export type MonitorType = (typeof MONITOR_TYPES)[number];

export const monitors = sqliteTable(
  "monitors",
  {
    config: text("config", { mode: "json" })
      .$type<JsonObject>()
      .default({})
      .notNull(),
    // Docker container whose last log lines are attached when an incident opens ("" = none).
    container: text("container").default("").notNull(),
    createdAt: createdAt(),
    // Engine-owned: "<source>/<container>" for monitors created from Docker labels, else null.
    discoveredKey: text("discovered_key"),
    enabled: integer("enabled", { mode: "boolean" }).default(true).notNull(),
    id: id(),
    intervalSeconds: integer("interval_seconds").default(60).notNull(),
    // Alert when the last hour's p95 latency is far above the 7-day baseline.
    latencyAnomaly: integer("latency_anomaly", { mode: "boolean" })
      .default(false)
      .notNull(),
    // Set when the monitor comes from warppulse.yaml; the UI then treats it as read-only.
    managed: integer("managed", { mode: "boolean" }).default(false).notNull(),
    name: text("name").notNull(),
    organizationId: orgId(),
    pushToken: text("push_token").unique(),
    // Re-alert every N minutes while an incident stays unacknowledged (0 = never).
    remindMinutes: integer("remind_minutes").default(0).notNull(),
    retries: integer("retries").default(2).notNull(),
    // AES-GCM envelope (see protocol/PROTOCOL.md) holding extra secret headers.
    secret: text("secret"),
    tags: text("tags", { mode: "json" })
      .$type<string[]>()
      .default([])
      .notNull(),
    timeoutSeconds: integer("timeout_seconds").default(10).notNull(),
    type: text("type", { enum: MONITOR_TYPES }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .default(nowMs)
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    index("monitors_org_idx").on(t.organizationId),
    uniqueIndex("monitors_discovered_uidx").on(
      t.organizationId,
      t.discoveredKey
    ),
  ]
);

/** Remote probes. The token is shown once in the dashboard; only its SHA-256 (hex) is stored. */
export const agents = sqliteTable(
  "agents",
  {
    createdAt: createdAt(),
    id: id(),
    // Engine-owned: bumped while the agent is connected.
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }),
    location: text("location").notNull(),
    name: text("name").notNull(),
    organizationId: orgId(),
    tokenHash: text("token_hash").notNull().unique(),
  },
  (t) => [index("agents_org_idx").on(t.organizationId)]
);

/** A monitor with rows here is checked from these agents instead of the engine. */
export const monitorAgents = sqliteTable(
  "monitor_agents",
  {
    agentId: text("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    monitorId: text("monitor_id")
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.monitorId, t.agentId] })]
);

export const MONITOR_STATUSES = [
  "pending",
  "up",
  "down",
  "degraded",
  "maintenance",
] as const;
export type MonitorStatus = (typeof MONITOR_STATUSES)[number];

/** Engine-owned runtime state, one row per monitor. */
export const monitorState = sqliteTable("monitor_state", {
  // Last latency-anomaly alert, so one slow spell alerts once (6 h cooldown).
  anomalyAlertedAt: integer("anomaly_alerted_at", { mode: "timestamp_ms" }),
  consecutiveFailures: integer("consecutive_failures").default(0).notNull(),
  lastCheckedAt: integer("last_checked_at", { mode: "timestamp_ms" }),
  lastLatencyMs: integer("last_latency_ms"),
  lastMessage: text("last_message"),
  monitorId: text("monitor_id")
    .primaryKey()
    .references(() => monitors.id, { onDelete: "cascade" }),
  since: integer("since", { mode: "timestamp_ms" }),
  status: text("status", { enum: MONITOR_STATUSES })
    .default("pending")
    .notNull(),
});

/** Engine-owned raw check results; pruned after the retention window. */
export const results = sqliteTable(
  "results",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    latencyMs: integer("latency_ms"),
    message: text("message"),
    monitorId: text("monitor_id")
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    ok: integer("ok", { mode: "boolean" }).notNull(),
    ts: integer("ts", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("results_monitor_ts_idx").on(t.monitorId, t.ts)]
);

/** Engine-owned: each agent location's own answer for monitors checked from agents. */
export const locationResults = sqliteTable(
  "location_results",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    latencyMs: integer("latency_ms"),
    location: text("location").notNull(),
    monitorId: text("monitor_id")
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    ok: integer("ok", { mode: "boolean" }).notNull(),
    ts: integer("ts", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("location_results_monitor_ts_idx").on(t.monitorId, t.ts)]
);

export const ROLLUP_BUCKETS = ["hour", "day"] as const;

/** Engine-owned aggregates for long-range charts and SLA numbers. */
export const rollups = sqliteTable(
  "rollups",
  {
    bucket: text("bucket", { enum: ROLLUP_BUCKETS }).notNull(),
    latencyP50: integer("latency_p50"),
    latencyP95: integer("latency_p95"),
    monitorId: text("monitor_id")
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    total: integer("total").notNull(),
    ts: integer("ts", { mode: "timestamp_ms" }).notNull(),
    up: integer("up").notNull(),
  },
  (t) => [primaryKey({ columns: [t.monitorId, t.bucket, t.ts] })]
);

export const INCIDENT_STATUSES = ["open", "acknowledged", "resolved"] as const;

export const incidents = sqliteTable(
  "incidents",
  {
    acknowledgedAt: integer("acknowledged_at", { mode: "timestamp_ms" }),
    acknowledgedBy: text("acknowledged_by").references(() => user.id, {
      onDelete: "set null",
    }),
    id: id(),
    lastNotifiedAt: integer("last_notified_at", { mode: "timestamp_ms" }),
    // Null for manual incidents posted straight to a status page.
    monitorId: text("monitor_id").references(() => monitors.id, {
      onDelete: "set null",
    }),
    organizationId: orgId(),
    resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
    startedAt: integer("started_at", { mode: "timestamp_ms" })
      .default(nowMs)
      .notNull(),
    status: text("status", { enum: INCIDENT_STATUSES })
      .default("open")
      .notNull(),
    statusPageId: text("status_page_id").references(() => statusPages.id, {
      onDelete: "cascade",
    }),
    title: text("title").notNull(),
  },
  (t) => [
    index("incidents_org_idx").on(t.organizationId, t.startedAt),
    index("incidents_monitor_idx").on(t.monitorId, t.status),
  ]
);

export const incidentUpdates = sqliteTable(
  "incident_updates",
  {
    authorId: text("author_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    id: id(),
    incidentId: text("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    source: text("source", { enum: ["auto", "manual"] }).notNull(),
    status: text("status", { enum: INCIDENT_STATUSES }).notNull(),
    // Engine-owned: set once status page subscribers have been queued for this update.
    subscribersNotifiedAt: integer("subscribers_notified_at", {
      mode: "timestamp_ms",
    }),
  },
  (t) => [index("incident_updates_incident_idx").on(t.incidentId)]
);

/** Engine-owned host metrics + container logs captured when an incident opens. */
export const snapshots = sqliteTable(
  "snapshots",
  {
    // hostinfo.Snapshot JSON (engine/internal/hostinfo).
    data: text("data", { mode: "json" }).$type<JsonObject>().notNull(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    incidentId: text("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    location: text("location").notNull(),
    takenAt: integer("taken_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("snapshots_incident_idx").on(t.incidentId)]
);

export const MAINTENANCE_REPEATS = ["none", "daily", "weekly"] as const;

export const maintenanceWindows = sqliteTable(
  "maintenance_windows",
  {
    createdAt: createdAt(),
    endsAt: integer("ends_at", { mode: "timestamp_ms" }).notNull(),
    id: id(),
    // Empty list = every monitor in the organization.
    monitorIds: text("monitor_ids", { mode: "json" })
      .$type<string[]>()
      .default([])
      .notNull(),
    organizationId: orgId(),
    repeat: text("repeat", { enum: MAINTENANCE_REPEATS })
      .default("none")
      .notNull(),
    startsAt: integer("starts_at", { mode: "timestamp_ms" }).notNull(),
    title: text("title").notNull(),
  },
  (t) => [index("maintenance_org_idx").on(t.organizationId)]
);

export const CHANNEL_TYPES = [
  "webhook",
  "telegram",
  "discord",
  "slack",
  "email",
  "ntfy",
] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];

export const notificationChannels = sqliteTable(
  "notification_channels",
  {
    // Non-secret settings, e.g. Telegram chat id or e-mail recipients.
    config: text("config", { mode: "json" })
      .$type<JsonObject>()
      .default({})
      .notNull(),
    createdAt: createdAt(),
    // Escalation: alert only if an incident is still open (unacknowledged) after N minutes; 0 = at once.
    escalateAfterMinutes: integer("escalate_after_minutes")
      .default(0)
      .notNull(),
    id: id(),
    name: text("name").notNull(),
    organizationId: orgId(),
    // AES-GCM envelope with tokens / webhook URLs (see protocol/PROTOCOL.md).
    secret: text("secret"),
    // Monitors carrying any of these tags alert here; "*" means every monitor.
    tags: text("tags", { mode: "json" })
      .$type<string[]>()
      .default([])
      .notNull(),
    type: text("type", { enum: CHANNEL_TYPES }).notNull(),
  },
  (t) => [index("channels_org_idx").on(t.organizationId)]
);

export const monitorChannels = sqliteTable(
  "monitor_channels",
  {
    channelId: text("channel_id")
      .notNull()
      .references(() => notificationChannels.id, { onDelete: "cascade" }),
    monitorId: text("monitor_id")
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.monitorId, t.channelId] })]
);

/** Engine-owned: which delayed (escalation) channels have been alerted for an incident. */
export const incidentEscalations = sqliteTable(
  "incident_escalations",
  {
    channelId: text("channel_id")
      .notNull()
      .references(() => notificationChannels.id, { onDelete: "cascade" }),
    incidentId: text("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    notifiedAt: integer("notified_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.incidentId, t.channelId] })]
);

export const statusPages = sqliteTable(
  "status_pages",
  {
    accentColor: text("accent_color"),
    createdAt: createdAt(),
    description: text("description"),
    // Custom domain such as status.client.com; Caddy asks /api/tls-ask before issuing a cert.
    domain: text("domain").unique(),
    id: id(),
    logoUrl: text("logo_url"),
    organizationId: orgId(),
    passcodeHash: text("passcode_hash"),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
  },
  (t) => [uniqueIndex("status_pages_slug_uidx").on(t.slug)]
);

export const statusPageComponents = sqliteTable(
  "status_page_components",
  {
    displayName: text("display_name"),
    groupName: text("group_name"),
    id: id(),
    monitorId: text("monitor_id")
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    position: integer("position").default(0).notNull(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
  },
  (t) => [index("components_page_idx").on(t.statusPageId)]
);

export const SUBSCRIBER_KINDS = ["email", "webhook"] as const;

/** Status page followers. token confirms (email double opt-in) and unsubscribes in one click. */
export const subscribers = sqliteTable(
  "subscribers",
  {
    // Null until the e-mail confirmation link is opened; webhooks start confirmed.
    confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    id: id(),
    kind: text("kind", { enum: SUBSCRIBER_KINDS }).notNull(),
    statusPageId: text("status_page_id")
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    // E-mail address or https webhook URL.
    target: text("target").notNull(),
    token: text("token").notNull().unique(),
  },
  (t) => [
    uniqueIndex("subscribers_page_target_uidx").on(
      t.statusPageId,
      t.kind,
      t.target
    ),
  ]
);

/** Everything that leaves the box goes through here; only the engine delivers it. */
export const outbox = sqliteTable(
  "outbox",
  {
    attempts: integer("attempts").default(0).notNull(),
    channelId: text("channel_id").references(() => notificationChannels.id, {
      onDelete: "cascade",
    }),
    createdAt: createdAt(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    // "notify": send payload {title, body, url?, status?} via channelId.
    // "email": send payload {to, subject, body, headers?} via the engine's SMTP settings.
    // "webhook": POST payload.body (JSON) to payload.url, public addresses only (subscriber webhooks).
    kind: text("kind", { enum: ["notify", "email", "webhook"] }).notNull(),
    lastError: text("last_error"),
    nextAttemptAt: integer("next_attempt_at", { mode: "timestamp_ms" })
      .default(nowMs)
      .notNull(),
    payload: text("payload", { mode: "json" }).$type<JsonObject>().notNull(),
    // "sent" or "failed" once done; null while pending.
    result: text("result", { enum: ["sent", "failed"] }),
  },
  (t) => [index("outbox_pending_idx").on(t.result, t.nextAttemptAt)]
);

/** Engine-owned: monthly SLA e-mails already queued, one row per workspace and month. */
export const reportDeliveries = sqliteTable(
  "report_deliveries",
  {
    month: text("month").notNull(), // "2026-11"
    organizationId: orgId(),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.month] })]
);

export const auditLog = sqliteTable(
  "audit_log",
  {
    action: text("action").notNull(),
    actorId: text("actor_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    id: id(),
    meta: text("meta", { mode: "json" }).$type<JsonObject>(),
    organizationId: orgId(),
    target: text("target"),
  },
  (t) => [index("audit_org_idx").on(t.organizationId, t.createdAt)]
);
