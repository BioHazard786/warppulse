// Client-safe validation for monitor forms and server functions. The config
// shapes match engine/internal/check (see protocol/PROTOCOL.md).
import { z } from "zod";

import { boundedInt } from "./form-errors";

const host = z
  .string()
  .trim()
  .min(1, "Host is required")
  .max(253)
  .regex(/^[\w.:[\]-]+$/, "Not a valid host name or IP");

const port = boundedInt(1, 65_535);
const warnDays = (fallback: number) => boundedInt(1, 365).default(fallback);

export const HTTP_METHODS = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
] as const;
export const DNS_RECORD_TYPES = [
  "A",
  "AAAA",
  "CNAME",
  "MX",
  "TXT",
  "NS",
] as const;

export const MAIL_TLS = ["none", "starttls", "tls"] as const;

const base = z.object({
  // Empty = checked from the engine itself.
  agentIds: z.array(z.string()).max(20).default([]),
  channelIds: z.array(z.string()).max(50).default([]),
  // Docker container whose logs go into the incident snapshot ("" = none).
  container: z
    .string()
    .trim()
    .max(128)
    .regex(
      /^[\w.-]*$/u,
      "Container names use letters, digits, dots, dashes and underscores"
    )
    .default(""),
  enabled: z.boolean().default(true),
  intervalSeconds: boundedInt(10, 86_400).default(60),
  latencyAnomaly: z.boolean().default(false),
  name: z.string().trim().min(1, "Name is required").max(100),
  remindMinutes: boundedInt(0, 1440).default(0),
  retries: boundedInt(0, 10).default(2),
  tags: z.array(z.string().trim().min(1).max(32)).max(20).default([]),
  timeoutSeconds: boundedInt(1, 60).default(10),
});

export const httpConfig = z.object({
  acceptStatus: z
    .string()
    .trim()
    .regex(
      /^\d{3}(-\d{3})?(\s*,\s*\d{3}(-\d{3})?)*$/,
      "Use codes or ranges like 200-299,404"
    )
    .default("200-299"),
  body: z.string().max(10_000).default(""),
  followRedirects: z.boolean().default(true),
  headers: z.record(z.string(), z.string()).default({}),
  ignoreTls: z.boolean().default(false),
  jsonExpected: z.string().max(500).default(""),
  jsonPath: z.string().max(200).default(""),
  keyword: z.string().max(500).default(""),
  keywordInvert: z.boolean().default(false),
  maxLatencyMs: boundedInt(0, 60_000).default(0),
  method: z.enum(HTTP_METHODS).default("GET"),
  url: z.url({ protocol: /^https?$/, error: "Enter an http(s) URL" }),
});

export const monitorInput = z.discriminatedUnion("type", [
  base.extend({
    config: httpConfig,
    // Merged into the request by the engine; stored encrypted, never sent back.
    secretHeaders: z.record(z.string(), z.string()).optional(),
    type: z.literal("http"),
  }),
  base.extend({ config: z.object({ host, port }), type: z.literal("tcp") }),
  base.extend({ config: z.object({ host }), type: z.literal("ping") }),
  base.extend({
    config: z.object({
      expected: z.string().trim().max(500).default(""),
      host,
      recordType: z.enum(DNS_RECORD_TYPES).default("A"),
      resolver: z
        .string()
        .trim()
        .regex(/^[\w.:[\]-]*:\d+$|^$/, "Use ip:port")
        .default(""),
    }),
    type: z.literal("dns"),
  }),
  base.extend({
    config: z.object({ host, port: port.default(443), warnDays: warnDays(14) }),
    type: z.literal("tls"),
  }),
  base.extend({
    config: z.object({ domain: host, warnDays: warnDays(30) }),
    type: z.literal("domain"),
  }),
  base.extend({ config: z.object({}).default({}), type: z.literal("push") }),
  base.extend({
    config: z.object({
      host,
      port: port.default(587),
      tls: z.enum(MAIL_TLS).default("starttls"),
    }),
    type: z.literal("smtp"),
  }),
  base.extend({
    config: z.object({
      host,
      port: port.default(993),
      tls: z.enum(MAIL_TLS).default("tls"),
    }),
    type: z.literal("imap"),
  }),
  base.extend({
    config: z.object({ host, port: port.default(5432) }),
    type: z.literal("postgres"),
  }),
  base.extend({
    config: z.object({ host, port: port.default(3306) }),
    type: z.literal("mysql"),
  }),
  base.extend({
    config: z.object({ host, port: port.default(6379) }),
    type: z.literal("redis"),
  }),
  base.extend({
    config: z.object({
      host,
      port: port.default(443),
      service: z.string().trim().max(200).default(""),
      tls: z.boolean().default(true),
    }),
    type: z.literal("grpc"),
  }),
  base.extend({
    config: z.object({
      url: z.url({ error: "Enter a ws(s):// URL", protocol: /^wss?$/u }),
    }),
    type: z.literal("websocket"),
  }),
]);

export type MonitorInput = z.input<typeof monitorInput>;
export type MonitorData = z.output<typeof monitorInput>;

/** One-line description of what a monitor checks, for lists. */
export const DEFAULT_PORTS: Record<string, number> = {
  grpc: 443,
  imap: 993,
  mysql: 3306,
  postgres: 5432,
  redis: 6379,
  smtp: 587,
  tcp: 443,
  tls: 443,
};

export const monitorTarget = (
  type: string,
  config: Record<string, unknown>
): string => {
  const c = config as Record<string, string | number | undefined>;
  switch (type) {
    case "http":
    case "websocket": {
      return String(c.url ?? "");
    }
    case "tcp":
    case "tls":
    case "smtp":
    case "imap":
    case "postgres":
    case "mysql":
    case "redis":
    case "grpc": {
      return `${c.host}:${c.port ?? DEFAULT_PORTS[type] ?? 443}`;
    }
    case "dns": {
      return `${c.recordType ?? "A"} ${c.host}`;
    }
    case "domain": {
      return String(c.domain ?? "");
    }
    case "push": {
      return "heartbeat";
    }
    default: {
      return String(c.host ?? "");
    }
  }
};
