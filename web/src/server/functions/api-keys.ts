import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { db } from "@/db/index";
import { auth } from "@/lib/auth";

import {
  createOrgApiKey,
  deleteOrgApiKey,
  listOrgApiKeys,
} from "../domain/api-keys";
import { actorMiddleware } from "../middleware";

export const listApiKeysFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .handler(({ context }) => listOrgApiKeys(db, context.actor));

export const createApiKeyFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator((input: { name: string; role: string }) => input)
  .handler(({ context, data }) =>
    createOrgApiKey(db, auth, context.actor, data)
  );

export const deleteApiKeyFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ context, data }) => deleteOrgApiKey(db, context.actor, data.id));
