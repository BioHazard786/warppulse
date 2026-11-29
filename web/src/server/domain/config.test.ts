import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { monitors, notificationChannels } from "@/db/schema";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { ForbiddenError } from "./actor";
import { createAgent } from "./agents";
import { applyConfig, exportConfig, planConfig } from "./config";
import { createMonitor, getMonitor } from "./monitors";

const KEY = "test-key";

const setup = async () => {
  const db = createTestDb();
  const owner = await makeActor(db);
  await db.insert(notificationChannels).values({
    name: "Ops",
    organizationId: owner.orgId,
    type: "webhook",
  });
  await createAgent(db, owner, { location: "eu", name: "EU 1" });
  return { db, owner };
};

const yaml = (body: string) => `version: 1\nmonitors:\n${body}`;

const API = `  - name: API
    type: http
    config: { url: "https://api.example.com/health" }
    channels: [Ops]
    locations: [eu]
`;

describe("warppulse.yaml", () => {
  it("plans and applies creates, updates and deletes of managed monitors only", async () => {
    const { db, owner } = await setup();
    await createMonitor(
      db,
      owner,
      { config: { host: "db", port: 5432 }, name: "Hand-made", type: "tcp" },
      KEY
    );

    const first = await applyConfig(db, owner, yaml(API), KEY);
    expect(first).toStrictEqual({
      create: ["API"],
      delete: [],
      unchanged: [],
      update: [],
    });
    const [api] = await db
      .select()
      .from(monitors)
      .where(eq(monitors.name, "API"));
    expect(api.managed).toBe(true);
    const view = await getMonitor(db, owner, api.id);
    expect(view.channelIds).toHaveLength(1);
    expect(view.agentIds).toHaveLength(1);

    const again = await planConfig(db, owner, yaml(API));
    expect(again.unchanged).toStrictEqual(["API"]);

    const edited = yaml(API.replace("[eu]", "[]"));
    await expect(planConfig(db, owner, edited)).resolves.toMatchObject({
      update: ["API"],
    });

    // Dropping API from the file deletes it; the hand-made monitor is never touched.
    const emptied = await applyConfig(
      db,
      owner,
      "version: 1\nmonitors: []\n",
      KEY
    );
    expect(emptied.delete).toStrictEqual(["API"]);
    const left = await db.select({ name: monitors.name }).from(monitors);
    expect(left).toStrictEqual([{ name: "Hand-made" }]);
  });

  it("exports YAML that plans as unchanged and holds no secrets", async () => {
    const { db, owner } = await setup();
    await applyConfig(
      db,
      owner,
      yaml(`${API}    secretHeaders: { Authorization: "Bearer s3cret" }\n`),
      KEY
    );
    const out = await exportConfig(db, owner);
    expect(out).not.toContain("s3cret");
    expect(out).toContain("api.example.com");
    const plan = await planConfig(db, owner, out);
    expect(plan).toMatchObject({ create: [], delete: [], update: [] });
  });

  it("reports problems by monitor name", async () => {
    const { db, owner } = await setup();
    const cases: [string, string][] = [
      [yaml(API.replace("[Ops]", "[Nope]")), 'API: unknown channel "Nope"'],
      [yaml(API.replace("[eu]", "[mars]")), 'API: no agent at location "mars"'],
      [yaml(API + API), 'duplicate monitor name "API"'],
      [yaml(API.replace("https://", "ftp://")), "API: config.url"],
      ["version: 2\nmonitors: []\n", "version"],
      ["monitors: [", "YAML"],
    ];
    const errors = await Promise.all(
      cases.map(([text]) =>
        planConfig(db, owner, text).then(
          () => "no error",
          (error: Error) => error.message
        )
      )
    );
    for (const [index, [, expected]] of cases.entries()) {
      expect(errors[index]).toContain(expected);
    }
  });

  it("lets viewers plan and export but not apply", async () => {
    const { db, owner } = await setup();
    const viewer = await makeActor(db, "viewer", owner.orgId);
    await expect(planConfig(db, viewer, yaml(API))).resolves.toMatchObject({
      create: ["API"],
    });
    await expect(exportConfig(db, viewer)).resolves.toContain("monitors");
    await expect(applyConfig(db, viewer, yaml(API), KEY)).rejects.toThrow(
      ForbiddenError
    );
  });
});

describe("warppulse.yaml and Docker discovery", () => {
  it("never plans, deletes or exports monitors discovered from container labels", async () => {
    const { db, owner } = await setup();
    await db.insert(monitors).values({
      config: { url: "https://web.example.com" },
      discoveredKey: "engine/web",
      managed: true,
      name: "web",
      organizationId: owner.orgId,
      type: "http",
    });
    const plan = await applyConfig(
      db,
      owner,
      "version: 1\nmonitors: []\n",
      KEY
    );
    expect(plan.delete).toStrictEqual([]);
    await expect(db.select().from(monitors)).resolves.toHaveLength(1);
    await expect(exportConfig(db, owner)).resolves.not.toContain(
      "web.example.com"
    );
  });
});
