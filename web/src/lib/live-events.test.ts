import { afterEach, describe, expect, it, vi } from "vitest";

import { applyLiveEvent, streamWhileVisible } from "./live-events";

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

describe(streamWhileVisible, () => {
  afterEach(() => vi.unstubAllGlobals());

  it("holds one stream while visible and none while hidden or cleaned up", () => {
    const open = new Set<EventTarget>();
    class FakeEventSource extends EventTarget {
      constructor() {
        super();
        open.add(this);
      }
      close() {
        open.delete(this);
      }
    }
    const page = Object.assign(new EventTarget(), {
      visibilityState: "visible",
    });
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal("document", page);
    const show = (state: string) => {
      page.visibilityState = state;
      page.dispatchEvent(new Event("visibilitychange"));
    };

    const onEvent = vi.fn<(ev: unknown) => void>();
    const stop = streamWhileVisible(onEvent);
    expect(open.size).toBe(1);
    show("hidden");
    expect(open.size).toBe(0);
    show("visible");
    expect(open.size).toBe(1);
    const [source] = open;
    source.dispatchEvent(new MessageEvent("message", { data: '{"ts":1}' }));
    expect(onEvent).toHaveBeenCalledExactlyOnceWith({ ts: 1 });
    stop();
    show("visible");
    expect(open.size).toBe(0);
  });
});
