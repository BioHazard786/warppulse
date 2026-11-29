// Imports an Uptime Kuma backup (Settings → Backup → Export JSON): notifications become
// channels, monitors become monitors. Anything Warppulse cannot represent is skipped and
// listed in the report rather than failing the whole import.
import { z } from "zod";

import type { Db } from "@/db/client";

import { requirePermission } from "./actor";
import type { Actor } from "./actor";
import { createChannel } from "./channels";
import { createMonitor } from "./monitors";

const kumaFile = z.object({
  monitorList: z.array(z.record(z.string(), z.unknown()), {
    error: "Not an Uptime Kuma backup: monitorList is missing",
  }),
  notificationList: z.array(z.record(z.string(), z.unknown())).default([]),
});

type Kuma = Record<string, unknown>;

export interface ImportReport {
  channels: number;
  monitors: number;
  notes: string[];
  skipped: string[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Math.round(v)));
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Kuma keeps each notification's settings as a JSON string. */
const channelFor = (n: Kuma) => {
  let cfg: Kuma = {};
  try {
    cfg = JSON.parse(str(n.config) || "{}");
  } catch {
    return { error: "unreadable settings" };
  }
  const name = str(n.name) || str(cfg.name) || "Imported";
  switch (cfg.type) {
    case "discord": {
      return {
        input: {
          name,
          secret: { webhookUrl: cfg.discordWebhookUrl },
          type: "discord",
        },
      };
    }
    case "slack": {
      return {
        input: {
          name,
          secret: { webhookUrl: cfg.slackwebhookURL },
          type: "slack",
        },
      };
    }
    case "telegram": {
      return {
        input: {
          config: { chatId: String(cfg.telegramChatID ?? "") },
          name,
          secret: { botToken: cfg.telegramBotToken },
          type: "telegram",
        },
      };
    }
    case "webhook": {
      return {
        input: { name, secret: { url: cfg.webhookURL }, type: "webhook" },
      };
    }
    case "ntfy": {
      return {
        input: {
          config: {
            server: str(cfg.ntfyserverurl) || "https://ntfy.sh",
            topic: cfg.ntfytopic,
          },
          name,
          secret: { token: str(cfg.ntfyaccesstoken) },
          type: "ntfy",
        },
      };
    }
    case "smtp": {
      return { input: { config: { to: cfg.smtpTo }, name, type: "email" } };
    }
    default: {
      return { error: `type ${String(cfg.type)} is not supported` };
    }
  }
};

const parseHeaders = (raw: unknown): Record<string, string> => {
  try {
    const parsed = JSON.parse(str(raw) || "{}");
    return Object.fromEntries(
      Object.entries(parsed).map(([k, v]) => [k, String(v)])
    );
  } catch {
    return {};
  }
};

const httpConfig = (m: Kuma) => ({
  acceptStatus: Array.isArray(m.accepted_statuscodes)
    ? m.accepted_statuscodes.join(",")
    : "200-299",
  body: str(m.body),
  followRedirects: num(m.maxredirects, 10) > 0,
  ignoreTls: m.ignoreTls === true,
  method: (str(m.method) || "GET").toUpperCase(),
  url: m.url,
});

/** Returns the monitor input, or why it cannot be imported. */
const monitorFor = (m: Kuma, notes: string[]) => {
  const type = str(m.type);
  switch (type) {
    case "http":
    case "keyword":
    case "json-query": {
      const config: Record<string, unknown> = httpConfig(m);
      if (type === "keyword") {
        config.keyword = str(m.keyword);
        config.keywordInvert = m.invertKeyword === true;
      }
      if (type === "json-query") {
        config.jsonPath = str(m.jsonPath);
        config.jsonExpected = str(m.expectedValue);
        notes.push(
          `${str(m.name)}: Kuma JSON queries use JSONata; check that "${str(m.jsonPath)}" works as a dot path.`
        );
      }
      const headers = parseHeaders(m.headers);
      return {
        input: {
          config,
          type: "http",
          // Kuma headers often carry credentials, so they are stored encrypted.
          ...(Object.keys(headers).length > 0
            ? { secretHeaders: headers }
            : {}),
        },
      };
    }
    case "port": {
      return {
        input: { config: { host: m.hostname, port: m.port }, type: "tcp" },
      };
    }
    case "ping": {
      return { input: { config: { host: m.hostname }, type: "ping" } };
    }
    case "dns": {
      const server = str(m.dns_resolve_server).split(",")[0]?.trim();
      return {
        input: {
          config: {
            host: m.hostname,
            recordType: str(m.dns_resolve_type) || "A",
            resolver: server ? `${server}:${num(m.dns_resolve_port, 53)}` : "",
          },
          type: "dns",
        },
      };
    }
    case "push": {
      notes.push(
        `${str(m.name)}: push monitors get a new push token; update the URL your job calls.`
      );
      return { input: { config: {}, type: "push" } };
    }
    default: {
      return { error: `type ${type || "unknown"} is not supported` };
    }
  }
};

export const importKuma = async (
  db: Db,
  actor: Actor,
  text: string,
  keyText: string
): Promise<ImportReport> => {
  requirePermission(actor, { channel: ["create"], monitor: ["create"] });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error("The file is not valid JSON.", { cause: error });
  }
  const file = kumaFile.parse(raw);
  const report: ImportReport = {
    channels: 0,
    monitors: 0,
    notes: [],
    skipped: [],
  };

  const channelIdByKumaId = new Map<string, string>();
  for (const n of file.notificationList) {
    const mapped = channelFor(n);
    const label = `Notification "${str(n.name)}"`;
    if (mapped.error) {
      report.skipped.push(`${label}: ${mapped.error}`);
      continue;
    }
    try {
      const id = await createChannel(db, actor, mapped.input, keyText);
      channelIdByKumaId.set(String(n.id), id);
      report.channels += 1;
    } catch (error) {
      report.skipped.push(`${label}: ${messageOf(error)}`);
    }
  }

  for (const m of file.monitorList) {
    const mapped = monitorFor(m, report.notes);
    const label = `Monitor "${str(m.name)}"`;
    if (mapped.error) {
      report.skipped.push(`${label}: ${mapped.error}`);
      continue;
    }
    const linked = Object.entries((m.notificationIDList ?? {}) as Kuma)
      .filter(([, on]) => on === true)
      .map(([kumaId]) => channelIdByKumaId.get(kumaId))
      .filter((id): id is string => id !== undefined);
    const tags = Array.isArray(m.tags)
      ? [...new Set(m.tags.map((t: Kuma) => str(t.name)).filter(Boolean))]
      : [];
    try {
      await createMonitor(
        db,
        actor,
        {
          ...mapped.input,
          channelIds: linked,
          enabled: m.active !== false,
          intervalSeconds: clamp(num(m.interval, 60), 10, 86_400),
          name: str(m.name),
          retries: clamp(num(m.maxretries, 0), 0, 10),
          tags,
          timeoutSeconds: clamp(num(m.timeout, 10), 1, 60),
        },
        keyText
      );
      report.monitors += 1;
    } catch (error) {
      report.skipped.push(`${label}: ${messageOf(error)}`);
    }
  }
  return report;
};
