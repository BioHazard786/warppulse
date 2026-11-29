import {
  IconChevronRight,
  IconMoodEmpty,
  IconMoodSmile,
} from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import {
  EmptyState,
  IncidentBadge,
  PageHeader,
  StatusDot,
} from "@/components/status";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatDuration, incidentMeta, relativeTime } from "@/lib/format";
import { incidentsQuery } from "@/lib/queries";
import type { IncidentFilter } from "@/lib/queries";

const FILTERS: IncidentFilter[] = ["active", "resolved", "all"];

const duration = (from: Date, to: Date | null) =>
  formatDuration((to ?? new Date()).getTime() - from.getTime());

const IncidentsPage = () => {
  const { filter } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(incidentsQuery(filter));
  return (
    <>
      <PageHeader
        description="Opened automatically when a monitor fails its retries, resolved when it recovers."
        title="Incidents"
      />
      <ToggleGroup
        aria-label="Show incidents"
        className="mb-6"
        onValueChange={(v) =>
          v[0] && navigate({ search: { filter: v[0] as IncidentFilter } })
        }
        spacing={0}
        value={[filter]}
        variant="outline"
      >
        {FILTERS.map((f) => (
          <ToggleGroupItem className="font-mono text-xs" key={f} value={f}>
            {f}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {data.length === 0 ? (
        <EmptyState
          icon={filter === "active" ? IconMoodSmile : IconMoodEmpty}
          title={filter === "active" ? "All clear" : "No incidents"}
        >
          {filter === "active"
            ? "Every monitor is healthy right now."
            : "Nothing has gone wrong yet."}
        </EmptyState>
      ) : (
        <ItemGroup className="gap-2">
          {data.map((i) => (
            <Item
              key={i.id}
              variant="outline"
              render={<Link params={{ id: i.id }} to="/incidents/$id" />}
            >
              <ItemMedia>
                <StatusDot
                  className="size-2.5"
                  status={incidentMeta(i.status).tone}
                />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{i.title}</ItemTitle>
                <ItemDescription>
                  {relativeTime(i.startedAt)} · lasted{" "}
                  {duration(i.startedAt, i.resolvedAt)}
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                <IncidentBadge status={i.status} />
                <IconChevronRight className="text-muted-foreground size-4" />
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      )}
    </>
  );
};

// Property order matters here: TanStack infers search -> deps -> loader types top to bottom.
export const Route = createFileRoute("/_app/incidents/")({
  validateSearch: z.object({
    filter: z.enum(["active", "resolved", "all"]).default("active"),
  }),
  loaderDeps: ({ search }) => ({ filter: search.filter }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(incidentsQuery(deps.filter)),
  head: () => ({ meta: [{ title: "Incidents · Warppulse" }] }),
  component: IncidentsPage,
});
