import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { auth } from "@/lib/auth";
import { handleApi } from "@/server/api-v1";
import { exportConfig } from "@/server/domain/config";

// GET: the workspace's monitors as warppulse.yaml (`warppulse export`).
export const Route = createFileRoute("/api/v1/config")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleApi(
          { auth, db },
          request,
          async (actor) =>
            new Response(await exportConfig(db, actor), {
              headers: { "Content-Type": "application/yaml; charset=utf-8" },
            })
        ),
    },
  },
});
