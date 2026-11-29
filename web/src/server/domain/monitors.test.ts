import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { auditLog, monitors, notificationChannels } from "@/db/schema";
import { openSecret } from "@/lib/secrets";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { ForbiddenError, NotFoundError } from "./actor";
import {
  createMonitor,
  deleteMonitor,
  getMonitor,
  listMonitors,
  updateMonitor,
} from "./monitors";

const KEY = "test-key";

const httpInput = {
  config: { url: "https://example.com/health" },
  name: "API",
  type: "http" as const,
};

describe("monitor management", () => {
  it("creates an http monitor with encrypted secret headers that never leave the server", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await createMonitor(
      db,
      owner,
      {
        ...httpInput,
        secretHeaders: { Authorization: "Bearer xyz" },
      },
      KEY
    );

    const [row] = await db.select().from(monitors).where(eq(monitors.id, id));
    expect(row.secret).toMatch(/^v1:/);
    expect(JSON.parse(await openSecret(KEY, row.secret ?? ""))).toEqual({
      headers: { Authorization: "Bearer xyz" },
    });
    expect(row.intervalSeconds).toBe(60);
    expect(row.retries).toBe(2);

    const view = await getMonitor(db, owner, id);
    expect(view.hasSecret).toBe(true);
    expect(view).not.toHaveProperty("secret");
    expect(view.config).toMatchObject({
      method: "GET",
      url: httpInput.config.url,
    });
  });

  it("validates per monitor type", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const bad = [
      { ...httpInput, config: { url: "ftp://x" } },
      { ...httpInput, intervalSeconds: 5 },
      { config: { host: "db", port: 0 }, name: "DB", type: "tcp" },
      { config: { host: "x" }, name: "X", type: "gopher" },
      { config: { host: "a.com", recordType: "SRV" }, name: "D", type: "dns" },
      { ...httpInput, name: "  " },
    ];
    for (const input of bad) {
      await expect(createMonitor(db, owner, input, KEY)).rejects.toThrow();
    }
  });

  it("gives push monitors a token, and drops it when the type changes", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await createMonitor(
      db,
      owner,
      { config: {}, name: "Backup", type: "push" },
      KEY
    );
    const view = await getMonitor(db, owner, id);
    expect(view.pushToken).toMatch(/^[\w-]{32}$/);

    await updateMonitor(
      db,
      owner,
      id,
      { config: { host: "a.com", port: 22 }, name: "SSH", type: "tcp" },
      KEY
    );
    expect((await getMonitor(db, owner, id)).pushToken).toBeNull();
  });

  it("keeps the secret when omitted on update and clears it with an empty object", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await createMonitor(
      db,
      owner,
      { ...httpInput, secretHeaders: { A: "1" } },
      KEY
    );
    await updateMonitor(db, owner, id, { ...httpInput, name: "Renamed" }, KEY);
    let view = await getMonitor(db, owner, id);
    expect(view.name).toBe("Renamed");
    expect(view.hasSecret).toBe(true);
    await updateMonitor(
      db,
      owner,
      id,
      { ...httpInput, secretHeaders: {} },
      KEY
    );
    view = await getMonitor(db, owner, id);
    expect(view.hasSecret).toBe(false);
  });

  it("isolates organizations", async () => {
    const db = createTestDb();
    const a = await makeActor(db);
    const b = await makeActor(db);
    const id = await createMonitor(db, a, httpInput, KEY);
    await expect(getMonitor(db, b, id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      updateMonitor(db, b, id, httpInput, KEY)
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteMonitor(db, b, id)).rejects.toBeInstanceOf(
      NotFoundError
    );
    await expect(listMonitors(db, b)).resolves.toEqual([]);
    await expect(listMonitors(db, a)).resolves.toHaveLength(1);
  });

  it("enforces roles: clients read, editors write", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const client = await makeActor(db, "client", owner.orgId);
    const editor = await makeActor(db, "editor", owner.orgId);
    await expect(
      createMonitor(db, client, httpInput, KEY)
    ).rejects.toBeInstanceOf(ForbiddenError);
    const id = await createMonitor(db, editor, httpInput, KEY);
    await expect(listMonitors(db, client)).resolves.toHaveLength(1);
    await expect(deleteMonitor(db, client, id)).rejects.toBeInstanceOf(
      ForbiddenError
    );
  });

  it("links only channels from the same organization", async () => {
    const db = createTestDb();
    const a = await makeActor(db);
    const b = await makeActor(db);
    const [foreign] = await db
      .insert(notificationChannels)
      .values({ name: "theirs", organizationId: b.orgId, type: "slack" })
      .returning();
    const [own] = await db
      .insert(notificationChannels)
      .values({ name: "ours", organizationId: a.orgId, type: "slack" })
      .returning();
    await expect(
      createMonitor(db, a, { ...httpInput, channelIds: [foreign.id] }, KEY)
    ).rejects.toBeInstanceOf(NotFoundError);
    const id = await createMonitor(
      db,
      a,
      { ...httpInput, channelIds: [own.id] },
      KEY
    );
    expect((await getMonitor(db, a, id)).channelIds).toEqual([own.id]);
  });

  it("refuses to edit monitors managed by warppulse.yaml", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await createMonitor(db, owner, httpInput, KEY);
    await db.update(monitors).set({ managed: true }).where(eq(monitors.id, id));
    await expect(
      updateMonitor(db, owner, id, httpInput, KEY)
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("records an audit trail", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await createMonitor(db, owner, httpInput, KEY);
    await deleteMonitor(db, owner, id);
    const actions = (await db.select().from(auditLog)).map((r) => r.action);
    expect(actions).toEqual(["monitor.create", "monitor.delete"]);
  });
});

describe("protocol monitor types", () => {
  it("validates and describes the new check types", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const good = [
      {
        config: { host: "mail.a.com", port: 587, tls: "starttls" },
        type: "smtp",
      },
      { config: { host: "mail.a.com" }, type: "imap" },
      { config: { host: "db" }, type: "postgres" },
      { config: { host: "db" }, type: "mysql" },
      { config: { host: "cache" }, type: "redis" },
      { config: { host: "api", port: 50_051, tls: false }, type: "grpc" },
      { config: { url: "wss://a.com/ws" }, type: "websocket" },
    ];
    const ids = await Promise.all(
      good.map((g) => createMonitor(db, owner, { ...g, name: g.type }, KEY))
    );
    const list = await listMonitors(db, owner);
    expect(list.find((m) => m.type === "postgres")?.target).toBe("db:5432");
    expect(list.find((m) => m.type === "websocket")?.target).toBe(
      "wss://a.com/ws"
    );
    expect(ids).toHaveLength(7);
    const bad = [
      { config: { url: "https://a.com" }, type: "websocket" },
      { config: { host: "m", tls: "maybe" }, type: "smtp" },
    ];
    const results = await Promise.allSettled(
      bad.map((b) => createMonitor(db, owner, { ...b, name: "x" }, KEY))
    );
    expect(results.every((r) => r.status === "rejected")).toBe(true);
  });
});
