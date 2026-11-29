import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { notificationChannels, outbox } from "@/db/schema";
import { openSecret } from "@/lib/secrets";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { ForbiddenError, NotFoundError } from "./actor";
import {
  channelDeliveries,
  createChannel,
  deleteChannel,
  listChannels,
  sendTestNotification,
  updateChannel,
} from "./channels";

const KEY = "test-key";
const webhook = {
  config: {},
  name: "Ops hook",
  secret: { signingSecret: "whsec", url: "https://hooks.example.com/x" },
  type: "webhook" as const,
};

describe("notification channels", () => {
  it("stores provider secrets encrypted and only reports that one exists", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await createChannel(db, owner, webhook, KEY);
    const [row] = await db
      .select()
      .from(notificationChannels)
      .where(eq(notificationChannels.id, id));
    expect(JSON.parse(await openSecret(KEY, row.secret ?? ""))).toEqual(
      webhook.secret
    );
    const [listed] = await listChannels(db, owner);
    expect(listed).toMatchObject({
      hasSecret: true,
      id,
      name: "Ops hook",
      type: "webhook",
    });
    expect(listed).not.toHaveProperty("secret");
  });

  it("validates each provider", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const bad = [
      { ...webhook, secret: { url: "not a url" } },
      { config: {}, name: "TG", secret: { botToken: "1:a" }, type: "telegram" },
      { config: { to: "nobody" }, name: "Mail", type: "email" },
      { config: { topic: "" }, name: "ntfy", type: "ntfy" },
      { config: {}, name: "Slack", type: "slack" }, // webhook URL is required on create
    ];
    for (const input of bad) {
      await expect(createChannel(db, owner, input, KEY)).rejects.toThrow();
    }
    await expect(
      createChannel(
        db,
        owner,
        { config: { to: "a@x.com, b@x.com" }, name: "Mail", type: "email" },
        KEY
      )
    ).resolves.toBeTypeOf("string");
  });

  it("keeps the secret when an update omits it", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await createChannel(db, owner, webhook, KEY);
    await updateChannel(
      db,
      owner,
      id,
      { ...webhook, name: "Renamed", secret: undefined },
      KEY
    );
    const [row] = await db
      .select()
      .from(notificationChannels)
      .where(eq(notificationChannels.id, id));
    expect(row.name).toBe("Renamed");
    expect(JSON.parse(await openSecret(KEY, row.secret ?? ""))).toEqual(
      webhook.secret
    );
  });

  it("queues a test notification for the engine to deliver", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await createChannel(db, owner, webhook, KEY);
    await sendTestNotification(db, owner, id);
    const [item] = await db.select().from(outbox);
    expect(item).toMatchObject({ channelId: id, kind: "notify" });
    expect(item.payload).toMatchObject({ event: "test" });
    const deliveries = await channelDeliveries(db, owner, id);
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].result).toBeNull();
  });

  it("hides channels from clients and isolates organizations", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const client = await makeActor(db, "client", owner.orgId);
    const viewer = await makeActor(db, "viewer", owner.orgId);
    const stranger = await makeActor(db);
    const id = await createChannel(db, owner, webhook, KEY);
    await expect(listChannels(db, client)).rejects.toBeInstanceOf(
      ForbiddenError
    );
    await expect(listChannels(db, viewer)).resolves.toHaveLength(1);
    await expect(sendTestNotification(db, viewer, id)).rejects.toBeInstanceOf(
      ForbiddenError
    );
    await expect(deleteChannel(db, stranger, id)).rejects.toBeInstanceOf(
      NotFoundError
    );
    await expect(sendTestNotification(db, stranger, id)).rejects.toBeInstanceOf(
      NotFoundError
    );
  });
});

describe("escalation", () => {
  it("stores how long a channel waits before it is alerted", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await createChannel(
      db,
      owner,
      {
        config: { topic: "pager" },
        escalateAfterMinutes: 15,
        name: "Pager",
        type: "ntfy",
      },
      KEY
    );
    const [row] = await db
      .select()
      .from(notificationChannels)
      .where(eq(notificationChannels.id, id));
    expect(row.escalateAfterMinutes).toBe(15);
    await updateChannel(
      db,
      owner,
      id,
      { config: { topic: "pager" }, name: "Pager", type: "ntfy" },
      KEY
    );
    const [after] = await db
      .select()
      .from(notificationChannels)
      .where(eq(notificationChannels.id, id));
    expect(after.escalateAfterMinutes).toBe(0);
  });
});
