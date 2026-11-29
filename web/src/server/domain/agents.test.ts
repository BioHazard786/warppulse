import { createHash } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { agents, monitorAgents, monitors } from "@/db/schema";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { ForbiddenError, NotFoundError } from "./actor";
import { createAgent, deleteAgent, listAgents } from "./agents";
import { createMonitor, getMonitor, updateMonitor } from "./monitors";

const KEY = "test-key";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

const httpMonitor = (agentIds: string[]) => ({
  agentIds,
  config: { url: "https://example.com" },
  name: "API",
  type: "http" as const,
});

describe("agents", () => {
  it("returns the token once and stores only its hash", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const { id, token } = await createAgent(db, owner, {
      location: "eu-west",
      name: "Frankfurt VPS",
    });

    expect(token).toMatch(/^wpa_[\w-]{40,}$/);
    const [row] = await db.select().from(agents).where(eq(agents.id, id));
    expect(row.tokenHash).toBe(sha256(token));
    expect(JSON.stringify(row)).not.toContain(token);

    const list = await listAgents(db, owner);
    expect(list).toHaveLength(1);
    expect(list[0]).not.toHaveProperty("tokenHash");
    expect(list[0]).toMatchObject({ location: "eu-west", online: false });
  });

  it("validates input", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    for (const input of [
      { location: "eu", name: " " },
      { location: "", name: "x" },
      { location: "has space", name: "x" },
    ]) {
      await expect(createAgent(db, owner, input)).rejects.toThrow();
    }
  });

  it("lets only owners and admins create or delete agents", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const editor = await makeActor(db, "editor", owner.orgId);
    const viewer = await makeActor(db, "viewer", owner.orgId);
    const input = { location: "eu", name: "A" };

    await expect(createAgent(db, editor, input)).rejects.toThrow(
      ForbiddenError
    );
    const { id } = await createAgent(db, owner, input);
    await expect(deleteAgent(db, editor, id)).rejects.toThrow(ForbiddenError);
    // Editors pick locations in the monitor form, so they can read the list.
    await expect(listAgents(db, editor)).resolves.toHaveLength(1);
    await expect(listAgents(db, viewer)).resolves.toHaveLength(1);
  });

  it("keeps agents inside their organization", async () => {
    const db = createTestDb();
    const a = await makeActor(db);
    const b = await makeActor(db);
    const { id } = await createAgent(db, a, { location: "eu", name: "A" });

    await expect(listAgents(db, b)).resolves.toHaveLength(0);
    await expect(deleteAgent(db, b, id)).rejects.toThrow(NotFoundError);
    await expect(createMonitor(db, b, httpMonitor([id]), KEY)).rejects.toThrow(
      NotFoundError
    );
  });

  it("assigns monitors to agents and bumps the monitor when an agent goes away", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const eu = await createAgent(db, owner, { location: "eu", name: "EU" });
    const us = await createAgent(db, owner, { location: "us", name: "US" });

    const monitorId = await createMonitor(
      db,
      owner,
      httpMonitor([eu.id, us.id]),
      KEY
    );
    expect(
      (await getMonitor(db, owner, monitorId)).agentIds.toSorted()
    ).toEqual([eu.id, us.id].toSorted());

    await updateMonitor(db, owner, monitorId, httpMonitor([us.id]), KEY);
    expect((await getMonitor(db, owner, monitorId)).agentIds).toEqual([us.id]);

    // The engine notices assignment changes through monitors.updated_at.
    await db
      .update(monitors)
      .set({ updatedAt: new Date(0) })
      .where(eq(monitors.id, monitorId));
    await deleteAgent(db, owner, us.id);
    const [row] = await db
      .select()
      .from(monitors)
      .where(eq(monitors.id, monitorId));
    expect(row.updatedAt.getTime()).toBeGreaterThan(0);
    await expect(
      db.select().from(monitorAgents).where(eq(monitorAgents.agentId, us.id))
    ).resolves.toHaveLength(0);
  });
});
