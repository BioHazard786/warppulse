import { describe, expect, it } from "vitest";

import type { Db } from "@/db/client";
import { incidents, incidentUpdates, monitorState, rollups } from "@/db/schema";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { ForbiddenError, NotFoundError } from "./actor";
import type { Actor } from "./actor";
import { createMaintenance } from "./maintenance";
import { createMonitor } from "./monitors";
import {
  createStatusPage,
  deleteStatusPage,
  findPublicPage,
  getStatusPage,
  isKnownDomain,
  listStatusPages,
  passcodeToken,
  publicStatus,
  updateStatusPage,
  verifyPasscode,
} from "./status-pages";

const NOW = Date.UTC(2026, 2, 10, 12);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const monitor = (db: Db, actor: Actor, name: string) =>
  createMonitor(
    db,
    actor,
    {
      config: { url: `https://internal.${name}.lan/health` },
      name,
      type: "http",
    },
    "k"
  );

const page = (overrides: Record<string, unknown> = {}) => ({
  components: [],
  slug: "acme",
  title: "Acme status",
  ...overrides,
});

describe("status page admin", () => {
  it("creates pages with ordered components and validates slug/domain", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const api = await monitor(db, owner, "api");
    const web = await monitor(db, owner, "web");
    const id = await createStatusPage(
      db,
      owner,
      page({
        components: [
          { displayName: "Website", groupName: "Public", monitorId: web },
          { displayName: "API", groupName: "Public", monitorId: api },
        ],
        domain: "Status.Acme.com",
      })
    );
    const got = await getStatusPage(db, owner, id);
    expect(got.domain).toBe("status.acme.com");
    expect(got.components.map((c) => c.displayName)).toEqual([
      "Website",
      "API",
    ]);
    expect(got.hasPasscode).toBe(false);

    for (const bad of [
      { slug: "Bad Slug" },
      { domain: "https://x.com" },
      { accentColor: "red" },
    ]) {
      await expect(
        createStatusPage(db, owner, page({ ...bad, slug: bad.slug ?? "other" }))
      ).rejects.toThrow();
    }
    await expect(createStatusPage(db, owner, page())).rejects.toThrow(
      /already taken/
    );
  });

  it("rejects components pointing at another org's monitors and enforces roles", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const stranger = await makeActor(db);
    const theirs = await monitor(db, stranger, "x");
    await expect(
      createStatusPage(db, owner, page({ components: [{ monitorId: theirs }] }))
    ).rejects.toBeInstanceOf(NotFoundError);
    const client = await makeActor(db, "client", owner.orgId);
    await expect(createStatusPage(db, client, page())).rejects.toBeInstanceOf(
      ForbiddenError
    );
    const id = await createStatusPage(db, owner, page());
    await expect(deleteStatusPage(db, stranger, id)).rejects.toBeInstanceOf(
      NotFoundError
    );
  });

  it("hashes the passcode, keeps it when omitted and clears it with an empty string", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const id = await createStatusPage(db, owner, page({ passcode: "letmein" }));
    let found = await findPublicPage(db, { slug: "acme" });
    expect(found?.passcodeHash).not.toContain("letmein");
    await expect(verifyPasscode(found!, "letmein")).resolves.toBe(true);
    await expect(verifyPasscode(found!, "nope")).resolves.toBe(false);

    await updateStatusPage(db, owner, id, page({ title: "Renamed" }));
    found = await findPublicPage(db, { slug: "acme" });
    expect(found?.title).toBe("Renamed");
    expect(found?.passcodeHash).toBeTruthy();

    await updateStatusPage(db, owner, id, page({ passcode: "" }));
    expect(
      (await findPublicPage(db, { slug: "acme" }))?.passcodeHash
    ).toBeNull();
  });

  it("derives a passcode cookie that changes when the passcode changes", () => {
    const a = passcodeToken("secret", { id: "p1", passcodeHash: "h1" });
    expect(a).toBe(passcodeToken("secret", { id: "p1", passcodeHash: "h1" }));
    expect(a).not.toBe(
      passcodeToken("secret", { id: "p1", passcodeHash: "h2" })
    );
    expect(a).not.toBe(
      passcodeToken("other", { id: "p1", passcodeHash: "h1" })
    );
  });

  it("answers the Caddy on-demand TLS question only for configured domains", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    await createStatusPage(db, owner, page({ domain: "status.acme.com" }));
    await expect(isKnownDomain(db, "status.acme.com")).resolves.toBe(true);
    await expect(isKnownDomain(db, "STATUS.ACME.COM")).resolves.toBe(true);
    await expect(isKnownDomain(db, "evil.com")).resolves.toBe(false);
  });
});

describe(publicStatus, () => {
  it("shows components, overall state, incidents and maintenance without leaking internals", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const api = await monitor(db, owner, "api");
    const web = await monitor(db, owner, "web");
    const hidden = await monitor(db, owner, "hidden");
    const pageId = await createStatusPage(
      db,
      owner,
      page({
        components: [
          { displayName: "Public API", groupName: "Core", monitorId: api },
          { groupName: "Core", monitorId: web },
        ],
      })
    );
    await db.insert(monitorState).values([
      {
        lastMessage: "dial tcp 10.0.0.5:443: refused",
        monitorId: api,
        status: "down",
      },
      { monitorId: web, status: "up" },
      { monitorId: hidden, status: "down" },
    ]);
    const [inc] = await db
      .insert(incidents)
      .values({
        monitorId: api,
        organizationId: owner.orgId,
        startedAt: new Date(NOW - 3_600_000),
        title: "api is down",
      })
      .returning();
    await db.insert(incidentUpdates).values([
      {
        incidentId: inc.id,
        message: "dial tcp 10.0.0.5:443: refused",
        source: "auto",
        status: "open",
      },
      {
        incidentId: inc.id,
        message: "We are on it.",
        source: "manual",
        status: "acknowledged",
      },
    ]);
    await db.insert(incidents).values({
      monitorId: hidden,
      organizationId: owner.orgId,
      title: "hidden is down",
    });
    await createMaintenance(db, owner, {
      endsAt: NOW + 3_600_000,
      monitorIds: [web],
      startsAt: NOW - 60_000,
      title: "Web deploy",
    });

    const found = await findPublicPage(db, { slug: "acme" });
    const view = await publicStatus(db, found!, NOW);

    expect(view.overall).toBe("outage");
    expect(view.groups).toHaveLength(1);
    expect(view.groups[0].components.map((c) => [c.name, c.status])).toEqual([
      ["Public API", "down"],
      ["web", "up"],
    ]);
    expect(view.groups[0].components[0].days).toHaveLength(90);
    expect(view.incidents).toHaveLength(1);
    expect(view.incidents[0].title).toBe("Public API outage");
    expect(view.incidents[0].updates.map((u) => u.message)).toEqual([
      "We detected a problem and are looking into it.",
      "We are on it.",
    ]);
    expect(view.incidents[0].affected).toEqual(["Public API"]);
    expect(view.maintenance.map((m) => m.title)).toEqual(["Web deploy"]);
    expect(view.windows).toMatchObject([
      { affected: ["web"], state: "active", title: "Web deploy" },
    ]);
    const json = JSON.stringify(view);
    for (const leak of [
      "10.0.0.5",
      "internal.api.lan",
      "hidden",
      pageId === "" ? "x" : "organizationId",
    ]) {
      expect(json).not.toContain(leak);
    }
  });

  it("announces upcoming windows and keeps recently finished ones", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const api = await monitor(db, owner, "api");
    const hidden = await monitor(db, owner, "hidden");
    await createStatusPage(
      db,
      owner,
      page({ components: [{ displayName: "API", monitorId: api }] })
    );
    const window = (title: string, days: number, monitorIds: string[] = []) =>
      createMaintenance(db, owner, {
        endsAt: NOW + days * DAY + HOUR,
        monitorIds,
        startsAt: NOW + days * DAY,
        title,
      });
    await window("Soon", 3, [api]);
    await window("Far away", 60);
    await window("Just done", -2);
    await window("Long ago", -120);
    await window("Elsewhere", 1, [hidden]);
    const found = await findPublicPage(db, { slug: "acme" });
    const view = await publicStatus(db, found!, NOW);
    expect(view.maintenance).toEqual([]);
    expect(
      view.windows.map((w) => [w.title, w.state, w.affected]).toSorted()
    ).toEqual([
      ["Just done", "past", ["API"]],
      ["Soon", "upcoming", ["API"]],
    ]);
    const { days } = view.groups[0].components[0];
    expect(days.at(-3)?.maintenance).toBeCloseTo(100 / 24);
    expect(days.at(-1)?.maintenance).toBe(0);
  });

  it("takes 90-day uptime from the daily rollups, not just recent raw results", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const api = await monitor(db, owner, "api");
    await createStatusPage(
      db,
      owner,
      page({ components: [{ monitorId: api }] })
    );
    await db.insert(rollups).values({
      bucket: "day",
      latencyP50: 120,
      monitorId: api,
      total: 100,
      ts: new Date(NOW - (NOW % DAY) - 60 * DAY),
      up: 90,
    });
    const found = await findPublicPage(db, { slug: "acme" });
    const view = await publicStatus(db, found!, NOW);
    const [component] = view.groups[0].components;
    expect(component.uptime).toBe(90);
    expect(component.days.at(-61)).toMatchObject({
      latencyMs: 120,
      uptime: 90,
    });
  });
});

describe("status page list", () => {
  it("includes the logo, for the avatar in the list", async () => {
    const db = createTestDb();
    const actor = await makeActor(db);
    await createStatusPage(db, actor, {
      logoUrl: "https://acme.example/logo.svg",
      slug: "acme",
      title: "Acme",
    });
    await expect(listStatusPages(db, actor)).resolves.toMatchObject([
      { logoUrl: "https://acme.example/logo.svg", slug: "acme" },
    ]);
  });
});
