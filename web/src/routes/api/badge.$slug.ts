import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { badgeSvg } from "@/server/badge";
import { findPublicPage, publicStatus } from "@/server/domain/status-pages";

export const Route = createFileRoute("/api/badge/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const page = await findPublicPage(db, {
          slug: params.slug.replace(/\.svg$/, ""),
        });
        if (!page || page.passcodeHash) {
          return new Response("not found", { status: 404 });
        }
        const { overall } = await publicStatus(db, page);
        return new Response(badgeSvg("status", overall), {
          headers: {
            "Cache-Control": "public, max-age=60",
            "Content-Type": "image/svg+xml",
          },
        });
      },
    },
  },
});
