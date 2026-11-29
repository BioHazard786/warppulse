import { createFileRoute } from "@tanstack/react-router";

import { PublicStatus } from "@/components/public-status";
import { getPublicStatusFn } from "@/server/functions/public";

const PublicStatusPage = () => {
  const data = Route.useLoaderData();
  const { slug } = Route.useParams();
  return <PublicStatus data={data} slug={slug} />;
};

export const Route = createFileRoute("/status/$slug")({
  loader: ({ params }) => getPublicStatusFn({ data: { slug: params.slug } }),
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
  component: PublicStatusPage,
});
