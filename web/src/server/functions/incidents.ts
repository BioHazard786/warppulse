import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { db } from "@/db/index";

import {
  acknowledgeIncident,
  createManualIncident,
  getIncident,
  listIncidents,
  postIncidentUpdate,
} from "../domain/incidents";
import { actorMiddleware } from "../middleware";

const byId = z.object({ id: z.string().min(1) });

export const listIncidentsFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .validator(z.object({ filter: z.enum(["active", "resolved", "all"]) }))
  .handler(({ context, data }) =>
    listIncidents(db, context.actor, data.filter)
  );

export const getIncidentFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(({ context, data }) => getIncident(db, context.actor, data.id));

export const acknowledgeIncidentFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(({ context, data }) =>
    acknowledgeIncident(db, context.actor, data.id)
  );

export const postIncidentUpdateFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(
    (input: {
      id: string;
      message: string;
      status: "open" | "acknowledged" | "resolved";
    }) => input
  )
  .handler(({ context, data }) =>
    postIncidentUpdate(db, context.actor, data.id, data)
  );

export const createManualIncidentFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(
    (input: { message: string; statusPageId: string; title: string }) => input
  )
  .handler(({ context, data }) =>
    createManualIncident(db, context.actor, data)
  );
