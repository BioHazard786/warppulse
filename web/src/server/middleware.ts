import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { ZodError } from "zod";

import { auth } from "@/lib/auth";

import { ForbiddenError } from "./domain/actor";
import { getSessionContext } from "./session";

/** Turns validation errors into one readable sentence for the UI. */
const toUserError = (error: unknown): unknown => {
  if (error instanceof ZodError) {
    return new Error(
      error.issues
        .map((i) =>
          i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message
        )
        .join("; ")
    );
  }
  return error;
};

export const errorMiddleware = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      throw toUserError(error);
    }
  }
);

/** For a person's own account, which needs no workspace. */
export const sessionMiddleware = createMiddleware({ type: "function" })
  .middleware([errorMiddleware])
  .server(async ({ next }) => {
    const current = await auth.api.getSession({
      headers: getRequest().headers,
    });
    if (!current) {
      throw new ForbiddenError("Please sign in.");
    }
    return next({ context: { session: current.session } });
  });

/** Every server function touching org data goes through this; route guards are only UX. */
export const actorMiddleware = createMiddleware({ type: "function" })
  .middleware([errorMiddleware])
  .server(async ({ next }) => {
    const session = await getSessionContext();
    if (!session?.actor) {
      throw new ForbiddenError("Please sign in and pick a workspace.");
    }
    return next({ context: { actor: session.actor } });
  });
