import { describe, expect, it } from "vitest";

import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { ForbiddenError, NotFoundError } from "./actor";
import {
  activeMaintenance,
  createMaintenance,
  deleteMaintenance,
  listMaintenance,
  maintenanceShare,
  windowActive,
  windowOccurrence,
} from "./maintenance";
import { createMonitor } from "./monitors";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const start = Date.UTC(2026, 0, 5, 2);

describe(windowActive, () => {
  // Mirrors engine/internal/store TestWindowActiveRepeats so both sides agree.
  it.each([
    ["none", 10 * 60_000, true],
    ["none", HOUR, false],
    ["daily", DAY + 10 * 60_000, true],
    ["daily", DAY + 2 * HOUR, false],
    ["weekly", 7 * DAY + 10 * 60_000, true],
    ["weekly", DAY + 10 * 60_000, false],
    ["none", DAY + 10 * 60_000, false],
    ["daily", -DAY + 10 * 60_000, false],
  ] as const)("%s at +%dms → %s", (repeat, offset, want) => {
    expect(windowActive(start, start + HOUR, repeat, start + offset)).toBe(
      want
    );
  });
});

describe("maintenance windows", () => {
  it("validates the window", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const bad = [
      { endsAt: start, startsAt: start, title: "Zero length" },
      {
        endsAt: start + 2 * DAY,
        repeat: "daily",
        startsAt: start,
        title: "Longer than its period",
      },
      { endsAt: start + HOUR, startsAt: start, title: "" },
    ];
    for (const input of bad) {
      await expect(createMaintenance(db, owner, input)).rejects.toThrow();
    }
  });

  it("scopes monitors to the org and reports active windows", async () => {
    const db = createTestDb();
    const owner = await makeActor(db);
    const other = await makeActor(db);
    const theirs = await createMonitor(
      db,
      other,
      { config: { url: "https://a.com" }, name: "A", type: "http" },
      "k"
    );
    await expect(
      createMaintenance(db, owner, {
        endsAt: start + HOUR,
        monitorIds: [theirs],
        startsAt: start,
        title: "x",
      })
    ).rejects.toBeInstanceOf(NotFoundError);

    const id = await createMaintenance(db, owner, {
      endsAt: start + HOUR,
      startsAt: start,
      title: "DB upgrade",
    });
    await expect(listMaintenance(db, owner)).resolves.toHaveLength(1);
    await expect(
      activeMaintenance(db, owner.orgId, start + 30 * 60_000)
    ).resolves.toHaveLength(1);
    await expect(
      activeMaintenance(db, owner.orgId, start + 2 * HOUR)
    ).resolves.toHaveLength(0);

    const client = await makeActor(db, "client", owner.orgId);
    await expect(deleteMaintenance(db, client, id)).rejects.toBeInstanceOf(
      ForbiddenError
    );
    await deleteMaintenance(db, owner, id);
    await expect(listMaintenance(db, owner)).resolves.toHaveLength(0);
  });
});

describe(windowOccurrence, () => {
  const end = start + HOUR;

  it("keeps one-off windows as they are", () => {
    expect(windowOccurrence(start, end, "none", start + 9 * DAY)).toStrictEqual(
      { endsAt: end, startsAt: start }
    );
  });

  it("gives the running occurrence of a repeating window, else the next one", () => {
    expect(
      windowOccurrence(start, end, "daily", start + 3 * DAY + 60_000)
    ).toStrictEqual({ endsAt: end + 3 * DAY, startsAt: start + 3 * DAY });
    expect(
      windowOccurrence(start, end, "weekly", start + 2 * HOUR)
    ).toStrictEqual({ endsAt: end + 7 * DAY, startsAt: start + 7 * DAY });
    expect(windowOccurrence(start, end, "daily", start - DAY)).toStrictEqual({
      endsAt: end,
      startsAt: start,
    });
  });
});

describe(maintenanceShare, () => {
  const day = start - (start % DAY);

  it("is the percentage of a day covered by one-off and weekly windows", () => {
    const w = (repeat: string) => ({
      endsAt: day + 6 * HOUR,
      repeat,
      startsAt: day,
    });
    expect(maintenanceShare([w("none")], day)).toBe(25);
    expect(maintenanceShare([w("none")], day + DAY)).toBe(0);
    expect(maintenanceShare([w("weekly")], day + 7 * DAY)).toBe(25);
    // A nightly backup slot would paint every day as maintenance.
    expect(maintenanceShare([w("daily")], day)).toBe(0);
  });

  it("never exceeds the whole day", () => {
    const all = { endsAt: day + 3 * DAY, repeat: "none", startsAt: day - DAY };
    expect(maintenanceShare([all, all], day)).toBe(100);
  });
});
