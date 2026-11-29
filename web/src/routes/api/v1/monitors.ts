import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { auth } from "@/lib/auth";
import { handleApi } from "@/server/api-v1";
import { listMonitors } from "@/server/domain/monitors";

// GET: every monitor in the key's workspace with its current status.
export const Route = createFileRoute("/api/v1/monitors")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleApi({ auth, db }, request, async (actor) =>
          Response.json(await listMonitors(db, actor))
        ),
    },
  },
});
