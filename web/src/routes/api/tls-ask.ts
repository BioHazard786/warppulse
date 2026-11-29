import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { isKnownDomain } from "@/server/domain/status-pages";

// Caddy on-demand TLS "ask" endpoint: 200 = issue a certificate for ?domain=, anything else = refuse.
export const Route = createFileRoute("/api/tls-ask")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const domain = new URL(request.url).searchParams.get("domain") ?? "";
        const ok =
          domain.length > 0 &&
          domain.length <= 253 &&
          (await isKnownDomain(db, domain));
        return new Response(ok ? "ok" : "unknown domain", {
          status: ok ? 200 : 404,
        });
      },
    },
  },
});
