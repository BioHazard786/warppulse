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

/** Subscribes to /api/events for the active workspace while the dashboard is open. */
export const useLiveEvents = () => {
  const queryClient = useQueryClient();
  useEffect(() => {
    const source = new EventSource("/api/events");
    source.addEventListener("message", (msg) => {
      const ev = JSON.parse(msg.data) as LiveEvent;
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
    });
    return () => source.close();
  }, [queryClient]);
};
