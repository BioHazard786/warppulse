import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { findPublicPage, publicStatus } from "@/server/domain/status-pages";
import { appBaseUrl } from "@/server/env";
import { atomFeed } from "@/server/feed";

// Atom feed of incidents. Passcode-protected pages have no feed.
export const Route = createFileRoute("/api/status/$slug/feed")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const page = await findPublicPage(db, { slug: params.slug });
        if (!page || page.passcodeHash) {
          return new Response("not found", { status: 404 });
        }
        const status = await publicStatus(db, page);
        const xml = atomFeed({
          incidents: status.incidents,
          pageUrl: page.domain
            ? `https://${page.domain}`
            : `${appBaseUrl()}/status/${page.slug}`,
          title: page.title,
        });
        return new Response(xml, {
          headers: {
            "Cache-Control": "public, max-age=60",
            "Content-Type": "application/atom+xml; charset=utf-8",
          },
        });
      },
    },
  },
});
