import { createFileRoute } from "@tanstack/react-router";

import { PublicStatus } from "@/components/public-status";
import { DOMAIN_SLUG, getPublicStatusFn } from "@/server/functions/public";

// Custom domains: status.client.com/ is rewritten here (lib/status-domain), and the page is found by Host header.
const DomainStatusPage = () => (
  <PublicStatus data={Route.useLoaderData()} slug={DOMAIN_SLUG} />
);

export const Route = createFileRoute("/status/")({
  loader: () => getPublicStatusFn({ data: { slug: DOMAIN_SLUG } }),
  head: ({ loaderData }) => ({
    meta: [
      {
        title:
          loaderData?.locked === false
            ? `${loaderData.status.page.title} status`
            : "Status",
      },
    ],
  }),
  component: DomainStatusPage,
});
