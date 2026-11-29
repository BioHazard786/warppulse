import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { can } from "@/lib/access";
import { auth } from "@/lib/auth";
import { resolveActor } from "@/server/domain/membership";
import { openEventStream } from "@/server/engine-client";

// Relays the engine's live results for the viewer's active workspace. The engine
// has no users, so this route is where the org scoping happens.
export const Route = createFileRoute("/api/events")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session) {
          return new Response("Unauthorized", { status: 401 });
        }
        const { actor } = await resolveActor(
          db,
          session.user.id,
          session.session.activeOrganizationId
        );
        if (!(actor && can(actor.role, { monitor: ["read"] }))) {
          return new Response("Forbidden", { status: 403 });
        }
        const upstream = await openEventStream(
          actor.orgId,
          request.signal
        ).catch(() => null);
        if (!upstream?.ok || !upstream.body) {
          return new Response("Engine unavailable", { status: 502 });
        }
        return new Response(upstream.body, {
          headers: {
            "Cache-Control": "no-store",
            "Content-Type": "text/event-stream",
            "X-Accel-Buffering": "no",
          },
        });
      },
    },
  },
});
