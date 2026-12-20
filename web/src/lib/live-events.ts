import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

export interface LiveEvent {
  latencyMs: number;
  message: string;
  monitorId: string;
  status: string;
  ts: number;
  type: string;
}

interface MonitorRow {
  id: string;
  lastCheckedAt: Date | null;
  lastLatencyMs: number | null;
  lastMessage: string | null;
  status: string;
}

/** Updates the monitor list in place so the dashboard stays live without refetching. */
export const applyLiveEvent = <T extends MonitorRow>(
  rows: T[] | undefined,
  ev: LiveEvent
): T[] | undefined =>
  rows?.map((r) =>
    r.id === ev.monitorId
      ? {
          ...r,
          lastCheckedAt: new Date(ev.ts),
          lastLatencyMs: ev.latencyMs,
          lastMessage: ev.message,
          status: r.status === "paused" ? "paused" : ev.status,
        }
      : r
  );

/**
 * Streams /api/events while the page is visible. Browsers keep pages they navigated away from
 * (back/forward cache) with their stream open, and over HTTP/1.1 six open streams block every
 * other request to the site. Returns the cleanup.
 */
export const streamWhileVisible = (onEvent: (ev: LiveEvent) => void) => {
  let source: EventSource | undefined;
  const sync = () => {
    source?.close();
    source = undefined;
    if (document.visibilityState === "visible") {
      source = new EventSource("/api/events");
      source.addEventListener("message", (msg) =>
        onEvent(JSON.parse(msg.data) as LiveEvent)
      );
    }
  };
  sync();
  document.addEventListener("visibilitychange", sync);
  return () => {
    document.removeEventListener("visibilitychange", sync);
    source?.close();
  };
};

/**
 * Keeps the active workspace's data live while the dashboard is open. Events missed while the
 * page was hidden need no replay: React Query refetches on return.
 */
export const useLiveEvents = () => {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      streamWhileVisible((ev) => {
        queryClient.setQueryData<MonitorRow[]>(["monitors"], (rows) =>
          applyLiveEvent(rows, ev)
        );
        void queryClient.invalidateQueries({
          queryKey: ["monitor", ev.monitorId],
        });
        void queryClient.invalidateQueries({
          queryKey: ["series", ev.monitorId, "24h"],
        });
        if (ev.status === "down" || ev.status === "up") {
          void queryClient.invalidateQueries({ queryKey: ["incidents"] });
        }
      }),
    [queryClient]
  );
};
