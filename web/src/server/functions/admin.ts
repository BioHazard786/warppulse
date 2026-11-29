import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { db } from "@/db/index";
import type { StatusPageInput } from "@/lib/status-page-schema";

import { listAudit } from "../domain/audit";
import {
  activeMaintenance,
  createMaintenance,
  deleteMaintenance,
  listMaintenance,
} from "../domain/maintenance";
import { slaReport } from "../domain/sla";
import {
  createStatusPage,
  deleteStatusPage,
  getStatusPage,
  listStatusPages,
  updateStatusPage,
} from "../domain/status-pages";
import { actorMiddleware } from "../middleware";

const byId = z.object({ id: z.string().min(1) });

export const listMaintenanceFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .handler(async ({ context }) => {
    const windows = await listMaintenance(db, context.actor);
    const active = new Set(
      (await activeMaintenance(db, context.actor.orgId, Date.now())).map(
        (w) => w.id
      )
    );
    return windows.map((w) => ({ ...w, active: active.has(w.id) }));
  });

export const createMaintenanceFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(
    (input: {
      endsAt: number;
      monitorIds: string[];
      repeat: "none" | "daily" | "weekly";
      startsAt: number;
      title: string;
    }) => input
  )
  .handler(({ context, data }) => createMaintenance(db, context.actor, data));

export const deleteMaintenanceFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(({ context, data }) =>
    deleteMaintenance(db, context.actor, data.id)
  );

export const listStatusPagesFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .handler(({ context }) => listStatusPages(db, context.actor));

export const getStatusPageFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(({ context, data }) => getStatusPage(db, context.actor, data.id));

export const createStatusPageFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator((input: StatusPageInput) => input)
  .handler(({ context, data }) => createStatusPage(db, context.actor, data));

export const updateStatusPageFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator((input: { id: string; page: StatusPageInput }) => input)
  .handler(({ context, data }) =>
    updateStatusPage(db, context.actor, data.id, data.page)
  );

export const deleteStatusPageFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(({ context, data }) => deleteStatusPage(db, context.actor, data.id));

export const listAuditFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .handler(({ context }) => listAudit(db, context.actor));

export const slaReportFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .validator(z.object({ month: z.string().max(7) }))
  .handler(({ context, data }) => slaReport(db, context.actor, data.month));
