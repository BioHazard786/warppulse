import { createFileRoute } from "@tanstack/react-router";
import { sql } from "drizzle-orm";

import { db } from "@/db/index";

export const Route = createFileRoute("/api/healthz")({
  server: {
    handlers: {
      GET: () => {
        db.run(sql`select 1`);
        return Response.json({ status: "ok" });
      },
    },
  },
});
