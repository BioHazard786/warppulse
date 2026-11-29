import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { auth } from "@/lib/auth";
import { bodyText, handleApi } from "@/server/api-v1";
import { applyConfig } from "@/server/domain/config";
import { secretKey } from "@/server/env";

// POST warppulse.yaml: create, update and delete managed monitors to match it.
export const Route = createFileRoute("/api/v1/config/apply")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleApi({ auth, db }, request, async (actor) =>
          Response.json(
            await applyConfig(db, actor, await bodyText(request), secretKey())
          )
        ),
    },
  },
});
