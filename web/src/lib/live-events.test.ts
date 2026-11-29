import { describe, expect, it } from "vitest";

import { applyLiveEvent } from "./live-events";

const row = {
  id: "m1",
  lastCheckedAt: null,
  lastLatencyMs: null,
  lastMessage: null,
  status: "pending",
};

describe(applyLiveEvent, () => {
  it("patches the matching monitor row and leaves the rest untouched", () => {
    const other = { ...row, id: "m2" };
    const next = applyLiveEvent([row, other], {
      latencyMs: 42,
      message: "HTTP 200",
      monitorId: "m1",
      status: "up",
      ts: 1000,
      type: "result",
    });
    expect(next?.[0]).toMatchObject({
      lastCheckedAt: new Date(1000),
      lastLatencyMs: 42,
      lastMessage: "HTTP 200",
      status: "up",
    });
    expect(next?.[1]).toBe(other);
  });

  it("keeps a paused monitor shown as paused and ignores unknown data", () => {
    const paused = { ...row, status: "paused" };
    expect(
      applyLiveEvent([paused], {
        latencyMs: 1,
        message: "",
        monitorId: "m1",
        status: "up",
        ts: 1,
        type: "result",
      })?.[0].status
    ).toBe("paused");
    expect(
      applyLiveEvent(undefined, {
        latencyMs: 1,
        message: "",
        monitorId: "m1",
        status: "up",
        ts: 1,
        type: "result",
      })
    ).toBeUndefined();
  });
});
