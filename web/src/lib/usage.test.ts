import { describe, expect, it } from "vitest";

import { usageAlert, usageLevel, usageOf } from "./usage";

const snap = {
  cpuPct: 12,
  diskPath: "/",
  diskUsedPct: 96,
  memTotalMb: 10_240,
  memUsedPct: 50,
};

describe("usage", () => {
  it("asks for attention at 75% and 90%", () => {
    expect([74, 75, 89, 90].map((p) => usageLevel(p).tone)).toStrictEqual([
      "up",
      "degraded",
      "degraded",
      "down",
    ]);
  });

  it("reads a snapshot and names the fullest resource", () => {
    const usage = usageOf(snap);
    expect(usage.map((u) => u.percent)).toStrictEqual([12, 50, 96]);
    expect(usage[1]?.detail).toBe("5.0 of 10.0 GB");
    expect(usageAlert(usage)).toStrictEqual({
      label: "Disk critical",
      status: "down",
    });
  });

  it("leaves out failed readings instead of showing them as 0%", () => {
    const usage = usageOf({ ...snap, errors: ["disk: permission denied"] });
    expect(usage.map((u) => u.label)).toStrictEqual(["CPU", "Memory"]);
    expect(usageAlert(usage)).toBeNull();
  });

  it("has nothing when the agent takes no snapshots", () => {
    expect(
      usageOf({ diskPath: "", errors: ["snapshots are not enabled"] })
    ).toStrictEqual([]);
  });
});
