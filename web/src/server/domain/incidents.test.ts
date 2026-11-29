import { describe, expect, it } from "vitest";

import type { Db } from "@/db/client";
import { snapshots, incidents, statusPages } from "@/db/schema";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { ForbiddenError, NotFoundError } from "./actor";
import type { Actor } from "./actor";
import {
  acknowledgeIncident,
  createManualIncident,
  getIncident,
  listIncidents,
  postIncidentUpdate,
} from "./incidents";
import { createMonitor } from "./monitors";

const openIncident = async (db: Db, actor: Actor) => {
  const monitorId = await createMonitor(
    db,
    actor,
    { config: { url: "https://a.com" }, name: "API", type: "http" },
    "k"
  );
  const [row] = await db
    .insert(incidents)
    .values({ monitorId, organizationId: actor.orgId, title: "API is down" })
    .returning();
  return row.id;
};

describe("incident workflow", () => {
  it("acknowledges an open incident once and records who did it", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await openIncident(db, owner);
    await acknowledgeIncident(db, owner, id);
    const inc = await getIncident(db, owner, id);
    expect(inc.status).toBe("acknowledged");
    expect(inc.acknowledgedBy).toBe(owner.userId);
    expect(inc.updates.map((u) => u.status)).toEqual(["acknowledged"]);
    await expect(acknowledgeIncident(db, owner, id)).rejects.toThrow(/open/);
  });

  it("resolving manually stamps resolvedAt", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await openIncident(db, owner);
    await postIncidentUpdate(db, owner, id, {
      message: "Fixed the DB",
      status: "resolved",
    });
    const inc = await getIncident(db, owner, id);
    expect(inc.status).toBe("resolved");
    expect(inc.resolvedAt).toBeInstanceOf(Date);
    await expect(listIncidents(db, owner, "active")).resolves.toHaveLength(0);
    await expect(listIncidents(db, owner, "all")).resolves.toHaveLength(1);
    await expect(
      postIncidentUpdate(db, owner, id, { message: "", status: "open" })
    ).rejects.toThrow();
  });

  it("lets clients read but not change incidents, and isolates orgs", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const client = await makeActor(db, "client", owner.orgId);
    const stranger = await makeActor(db);
    const id = await openIncident(db, owner);
    await expect(listIncidents(db, client, "active")).resolves.toHaveLength(1);
    await expect(acknowledgeIncident(db, client, id)).rejects.toBeInstanceOf(
      ForbiddenError
    );
    await expect(getIncident(db, stranger, id)).rejects.toBeInstanceOf(
      NotFoundError
    );
    await expect(listIncidents(db, stranger, "all")).resolves.toHaveLength(0);
  });

  it("posts manual incidents only to the org's own status pages", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const other = await makeActor(db);
    const [page] = await db
      .insert(statusPages)
      .values({ organizationId: other.orgId, slug: "theirs", title: "Theirs" })
      .returning();
    await expect(
      createManualIncident(db, owner, {
        message: "Investigating",
        statusPageId: page.id,
        title: "Slow",
      })
    ).rejects.toBeInstanceOf(NotFoundError);
    const [own] = await db
      .insert(statusPages)
      .values({ organizationId: owner.orgId, slug: "ours", title: "Ours" })
      .returning();
    const id = await createManualIncident(db, owner, {
      message: "Investigating",
      statusPageId: own.id,
      title: "Slow",
    });
    const inc = await getIncident(db, owner, id);
    expect(inc).toMatchObject({
      monitorId: null,
      statusPageId: own.id,
      title: "Slow",
    });
    expect(inc.updates[0]).toMatchObject({
      message: "Investigating",
      source: "manual",
    });
  });
});

describe("incident snapshots", () => {
  it("shows host snapshots to staff but never to clients", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const client = await makeActor(db, "client", owner.orgId);
    const id = await openIncident(db, owner);
    await db.insert(snapshots).values({
      data: { load1: 9.5, logs: ["panic: out of memory"] },
      incidentId: id,
      location: "eu",
      takenAt: new Date(),
    });
    const staffView = await getIncident(db, owner, id);
    const clientView = await getIncident(db, client, id);
    expect(staffView.snapshots).toMatchObject([{ location: "eu" }]);
    expect(clientView.snapshots).toStrictEqual([]);
  });
});
