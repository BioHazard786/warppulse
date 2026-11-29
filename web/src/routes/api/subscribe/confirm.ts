import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { confirmSubscriber } from "@/server/domain/subscribers";

// The link in the opt-in e-mail. Confirms, then sends the visitor to the page.
export const Route = createFileRoute("/api/subscribe/confirm")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("token") ?? "";
        const page = token ? await confirmSubscriber(db, token) : null;
        if (!page) {
          return new Response("This confirmation link is invalid or expired.", {
            status: 404,
          });
        }
        return Response.redirect(
          new URL(`/status/${page.slug}?subscribed=1`, request.url),
          303
        );
      },
    },
  },
});
