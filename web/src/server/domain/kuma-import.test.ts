import { describe, expect, it } from "vitest";

import { monitors, notificationChannels } from "@/db/schema";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { ForbiddenError } from "./actor";
import { importKuma } from "./kuma-import";
import { getMonitor } from "./monitors";

const KEY = "test-key";

// Shaped like an Uptime Kuma "Backup → Export" file.
const backup = {
  monitorList: [
    {
      accepted_statuscodes: ["200-299", "301"],
      active: true,
      body: "",
      headers: '{"Authorization":"Bearer abc"}',
      id: 1,
      ignoreTls: false,
      interval: 30,
      maxredirects: 10,
      maxretries: 3,
      method: "GET",
      name: "Website",
      notificationIDList: { "1": true, "9": true },
      tags: [{ name: "prod", value: "" }],
      timeout: 24,
      type: "http",
      url: "https://example.com",
    },
    {
      active: false,
      id: 2,
      interval: 60,
      invertKeyword: true,
      keyword: "error",
      maxretries: 0,
      name: "Login page",
      type: "keyword",
      url: "https://example.com/login",
    },
    {
      hostname: "db.internal",
      id: 3,
      interval: 60,
      name: "DB",
      port: 5432,
      type: "port",
    },
    {
      dns_resolve_server: "1.1.1.1",
      dns_resolve_type: "A",
      hostname: "example.com",
      id: 4,
      interval: 300,
      name: "DNS",
      type: "dns",
    },
    { id: 5, interval: 60, name: "Nightly backup", type: "push" },
    { hostname: "10.0.0.1", id: 6, interval: 20, name: "Router", type: "ping" },
    { id: 7, name: "Group", type: "group" },
    { id: 8, name: "Broker", type: "mqtt" },
  ],
  notificationList: [
    {
      config: JSON.stringify({
        discordWebhookUrl: "https://discord.com/api/webhooks/1/x",
        name: "Discord",
        type: "discord",
      }),
      id: 1,
      name: "Discord",
    },
    {
      config: JSON.stringify({ name: "Pager", type: "pagerduty" }),
      id: 2,
      name: "Pager",
    },
    {
      config: JSON.stringify({
        name: "Ops TG",
        telegramBotToken: "123:abc",
        telegramChatID: "-100",
        type: "telegram",
      }),
      id: 3,
      name: "Ops TG",
    },
  ],
  version: "1.23.0",
};

describe("Uptime Kuma import", () => {
  it("maps monitors and notifications and reports what it skipped", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const report = await importKuma(db, owner, JSON.stringify(backup), KEY);

    expect(report.channels).toBe(2);
    expect(report.monitors).toBe(6);
    expect(report.skipped.join("\n")).toMatch(/Pager.*pagerduty/u);
    expect(report.skipped.join("\n")).toMatch(/Group.*group/u);
    expect(report.skipped.join("\n")).toMatch(/Broker.*mqtt/u);
    expect(report.notes.join("\n")).toMatch(/push token/u);

    const rows = await db.select().from(monitors);
    const byName = new Map(rows.map((r) => [r.name, r]));
    const site = byName.get("Website");
    expect(site).toMatchObject({
      intervalSeconds: 30,
      retries: 3,
      type: "http",
    });
    expect(site?.config).toMatchObject({ acceptStatus: "200-299,301" });
    expect(site?.secret).toMatch(/^v1:/u); // Kuma headers can hold credentials
    const view = await getMonitor(db, owner, site?.id ?? "");
    expect(view.channelIds).toHaveLength(1);
    expect(view.tags).toStrictEqual(["prod"]);

    expect(byName.get("Login page")).toMatchObject({ enabled: false });
    expect(byName.get("Login page")?.config).toMatchObject({
      keyword: "error",
      keywordInvert: true,
    });
    expect(byName.get("DB")?.config).toMatchObject({
      host: "db.internal",
      port: 5432,
    });
    expect(byName.get("DNS")?.config).toMatchObject({ resolver: "1.1.1.1:53" });
    expect(byName.get("Router")?.intervalSeconds).toBe(20);
    expect(byName.get("Nightly backup")?.pushToken).toBeTruthy();

    const channels = await db.select().from(notificationChannels);
    expect(channels.map((c) => c.type).toSorted()).toStrictEqual([
      "discord",
      "telegram",
    ]);
  });

  it("rejects files that are not Kuma backups, and viewers", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const viewer = await makeActor(db, "viewer", owner.orgId);
    await expect(importKuma(db, owner, "{nope", KEY)).rejects.toThrow("JSON");
    await expect(importKuma(db, owner, "{}", KEY)).rejects.toThrow(
      "monitorList"
    );
    await expect(
      importKuma(db, viewer, JSON.stringify(backup), KEY)
    ).rejects.toThrow(ForbiddenError);
  });
});
