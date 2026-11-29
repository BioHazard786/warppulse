import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { findPublicPage, publicStatus } from "@/server/domain/status-pages";

// Public JSON for scripts and embeds. Passcode-protected pages are not exposed here.
export const Route = createFileRoute("/api/status/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const page = await findPublicPage(db, { slug: params.slug });
        if (!page || page.passcodeHash) {
          return Response.json({ error: "not found" }, { status: 404 });
        }
        return Response.json(await publicStatus(db, page), {
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "public, max-age=30",
          },
        });
      },
    },
  },
});
