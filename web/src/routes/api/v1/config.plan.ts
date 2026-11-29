import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { auth } from "@/lib/auth";
import { bodyText, handleApi } from "@/server/api-v1";
import { planConfig } from "@/server/domain/config";

// POST warppulse.yaml: what apply would change, without changing anything.
export const Route = createFileRoute("/api/v1/config/plan")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleApi({ auth, db }, request, async (actor) =>
          Response.json(await planConfig(db, actor, await bodyText(request)))
        ),
    },
  },
});
