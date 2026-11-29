import {
  IconExternalLink,
  IconMoodEmpty,
  IconPencil,
  IconPlus,
} from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";

import { EntityAvatar } from "@/components/entity-avatar";
import { EmptyState, PageHeader } from "@/components/status";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { statusPagesQuery } from "@/lib/queries";
import { useCan } from "@/lib/use-actor";

const StatusPagesPage = () => {
  const { data } = useSuspenseQuery(statusPagesQuery);
  const allowed = useCan();
  return (
    <>
      <PageHeader
        actions={
          allowed({ statusPage: ["create"] }) ? (
            <Button
              nativeButton={false}
              render={<Link to="/status-pages/new" />}
            >
              <IconPlus data-icon="inline-start" />
              New status page
            </Button>
          ) : null
        }
        description="Public pages for your clients, optionally on their own domain."
        title="Status pages"
      />
      {data.length === 0 ? (
        <EmptyState icon={IconMoodEmpty} title="No status pages yet">
          Give each client a public page, optionally on their own domain.
        </EmptyState>
      ) : (
        <ItemGroup className="gap-2">
          {data.map((p) => (
            <Item key={p.id} variant="outline">
              <ItemMedia>
                <EntityAvatar
                  className="size-9"
                  image={p.logoUrl}
                  kind="workspace"
                  name={p.slug}
                />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>
                  <Link
                    className="hover:underline"
                    params={{ id: p.id }}
                    to="/status-pages/$id"
                  >
                    {p.title}
                  </Link>
                </ItemTitle>
                <ItemDescription className="font-mono">
                  {p.domain ?? `/status/${p.slug}`}
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                <ButtonGroup>
                  <Button
                    nativeButton={false}
                    render={
                      <Link params={{ id: p.id }} to="/status-pages/$id" />
                    }
                    size="sm"
                    variant="outline"
                  >
                    <IconPencil data-icon="inline-start" />
                    Edit
                  </Button>
                  <Button
                    nativeButton={false}
                    render={
                      <a
                        href={`/status/${p.slug}`}
                        rel="noopener noreferrer"
                        target="_blank"
                      />
                    }
                    size="sm"
                    variant="outline"
                  >
                    <IconExternalLink data-icon="inline-start" />
                    Open
                  </Button>
                </ButtonGroup>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      )}
    </>
  );
};

export const Route = createFileRoute("/_app/status-pages/")({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(statusPagesQuery),
  head: () => ({ meta: [{ title: "Status pages · Warppulse" }] }),
  component: StatusPagesPage,
});
