// /api/v1: org-scoped JSON/YAML API for scripts and the warppulse CLI, authenticated
// with Better Auth org API keys (Authorization: Bearer wpk_…).
import type { Db } from "@/db/client";
import type { Auth } from "@/lib/auth-factory";

import { ForbiddenError, NotFoundError } from "./domain/actor";
import type { Actor } from "./domain/actor";
import { actorFromApiKey } from "./domain/api-keys";

const MAX_BODY_BYTES = 1_000_000;

const error = (status: number, message: string) =>
  Response.json({ error: message }, { status });

export const handleApi = async (
  deps: { auth: Auth; db: Db },
  request: Request,
  handler: (actor: Actor) => Response | Promise<Response>
): Promise<Response> => {
  const actor = await actorFromApiKey(
    deps.auth,
    request.headers.get("authorization")
  );
  if (!actor) {
    return error(401, "missing or invalid API key");
  }
  try {
    return await handler(actor);
  } catch (error_) {
    if (error_ instanceof ForbiddenError) {
      return error(403, error_.message);
    }
    if (error_ instanceof NotFoundError) {
      return error(404, error_.message);
    }
    return error(400, error_ instanceof Error ? error_.message : "bad request");
  }
};

/** Reads a request body as text, refusing anything over 1 MB. */
export const bodyText = async (request: Request) => {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new Error("body too large (max 1 MB)");
  }
  return text;
};
