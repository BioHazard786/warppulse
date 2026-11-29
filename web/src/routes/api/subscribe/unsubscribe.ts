import { createFileRoute } from "@tanstack/react-router";

import { db } from "@/db/index";
import { unsubscribe } from "@/server/domain/subscribers";

const page = (body: string, status = 200) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Unsubscribe</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem">${body}</body>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" }, status }
  );

const tokenOf = (request: Request) =>
  (new URL(request.url).searchParams.get("token") ?? "").replaceAll(
    /[^\w-]/gu,
    ""
  );

// GET shows a button (mail scanners prefetch links); POST unsubscribes, which also
// serves RFC 8058 one-click unsubscribe from the List-Unsubscribe-Post header.
export const Route = createFileRoute("/api/subscribe/unsubscribe")({
  server: {
    handlers: {
      GET: ({ request }) =>
        page(
          `<p>Stop receiving status updates?</p><form method="post" action="?token=${tokenOf(request)}"><button type="submit">Unsubscribe</button></form>`
        ),
      POST: async ({ request }) => {
        const ok = await unsubscribe(db, tokenOf(request));
        return ok
          ? page("<p>You are unsubscribed.</p>")
          : page("<p>This link is invalid or was already used.</p>", 404);
      },
    },
  },
});
