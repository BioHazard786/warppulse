import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { db } from "@/db/index";
import type { MonitorInput } from "@/lib/monitor-schema";

import { requirePermission } from "../domain/actor";
import { importKuma } from "../domain/kuma-import";
import {
  createMonitor,
  deleteMonitor,
  getMonitor,
  listMonitors,
  setMonitorEnabled,
  updateMonitor,
} from "../domain/monitors";
import {
  locationSeries,
  monitorSeries,
  RANGES,
  uptimeSince,
} from "../domain/stats";
import type { Range } from "../domain/stats";
import { runMonitorNow } from "../engine-client";
import { pushBaseUrl, secretKey } from "../env";
import { actorMiddleware } from "../middleware";

const byId = z.object({ id: z.string().min(1) });
const DAY = 86_400_000;

export const listMonitorsFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .handler(async ({ context }) => {
    const rows = await listMonitors(db, context.actor);
    const uptime = await uptimeSince(
      db,
      rows.map((r) => r.id),
      Date.now() - DAY
    );
    return rows.map((r) => ({ ...r, uptime24h: uptime.get(r.id) ?? null }));
  });

export const getMonitorFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(async ({ context, data }) => {
    const m = await getMonitor(db, context.actor, data.id);
    return {
      ...m,
      pushUrl: m.pushToken ? `${pushBaseUrl()}/push/${m.pushToken}` : null,
    };
  });

export const monitorSeriesFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .validator(
    z.object({
      id: z.string().min(1),
      range: z.enum(Object.keys(RANGES) as [Range, ...Range[]]),
    })
  )
  .handler(({ context, data }) =>
    monitorSeries(db, context.actor, data.id, data.range)
  );

export const createMonitorFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator((input: MonitorInput) => input)
  .handler(({ context, data }) =>
    createMonitor(db, context.actor, data, secretKey())
  );

export const updateMonitorFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator((input: { id: string; monitor: MonitorInput }) => input)
  .handler(({ context, data }) =>
    updateMonitor(db, context.actor, data.id, data.monitor, secretKey())
  );

export const setMonitorEnabledFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(z.object({ enabled: z.boolean(), id: z.string().min(1) }))
  .handler(({ context, data }) =>
    setMonitorEnabled(db, context.actor, data.id, data.enabled)
  );

export const deleteMonitorFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(({ context, data }) => deleteMonitor(db, context.actor, data.id));

export const runMonitorNowFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(async ({ context, data }) => {
    requirePermission(context.actor, { monitor: ["update"] });
    await getMonitor(db, context.actor, data.id); // ownership check before touching the engine
    return runMonitorNow(data.id);
  });

export const importKumaFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(z.object({ text: z.string().max(10_000_000) }))
  .handler(({ context, data }) =>
    importKuma(db, context.actor, data.text, secretKey())
  );

export const locationSeriesFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .validator(
    z.object({
      id: z.string().min(1),
      range: z.enum(Object.keys(RANGES) as [Range, ...Range[]]),
    })
  )
  .handler(({ context, data }) =>
    locationSeries(db, context.actor, data.id, data.range)
  );
