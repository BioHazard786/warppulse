import { IconMoodPuzzled, IconPlus } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { cn } from "cn";

import {
  EmptyState,
  PageHeader,
  Section,
  Stat,
  StatRow,
  StatusBadge,
  StatusDot,
} from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatLatency,
  formatUptime,
  relativeTime,
  statusMeta,
  TONE_DOT,
} from "@/lib/format";
import { monitorsQuery } from "@/lib/queries";
import { useCan } from "@/lib/use-actor";

const ORDER: Record<string, number> = {
  degraded: 1,
  down: 0,
  maintenance: 2,
  paused: 5,
  pending: 3,
  up: 4,
};

const FLEET = ["up", "down", "degraded", "paused"] as const;

const MonitorsPage = () => {
  const { data } = useSuspenseQuery(monitorsQuery);
  const allowed = useCan();
  const monitors = data.toSorted(
    (a, b) =>
      (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) ||
      a.name.localeCompare(b.name)
  );
  const counts: Record<string, number> = {};
  for (const m of monitors) {
    counts[m.status] = (counts[m.status] ?? 0) + 1;
  }
  const down = counts.down ?? 0;

  return (
    <>
      <PageHeader
        actions={
          allowed({ monitor: ["create"] }) ? (
            <>
              <Button
                nativeButton={false}
                render={<Link to="/import" />}
                variant="outline"
              >
                Import from Kuma
              </Button>
              <Button nativeButton={false} render={<Link to="/monitors/new" />}>
                <IconPlus data-icon="inline-start" /> New monitor
              </Button>
            </>
          ) : null
        }
        description={
          monitors.length
            ? `${monitors.length} monitors, ${down} down`
            : undefined
        }
        title="Monitors"
      />
      {monitors.length === 0 ? (
        <EmptyState
          action={
            allowed({ monitor: ["create"] }) ? (
              <Button nativeButton={false} render={<Link to="/monitors/new" />}>
                <IconPlus data-icon="inline-start" />
                New monitor
              </Button>
            ) : null
          }
          icon={IconMoodPuzzled}
          title="No monitors yet"
        >
          Add an HTTP, TCP, ping, DNS, TLS, domain or heartbeat monitor to get
          started.
        </EmptyState>
      ) : (
        <div className="grid gap-10">
          <Section aside={down ? `${down} down` : "all clear"} title="Fleet">
            <StatRow>
              {FLEET.map((s) => (
                <Stat key={s} label={statusMeta(s).label}>
                  <span className="flex items-center gap-3">
                    <StatusDot className="size-2.5" status={s} />
                    {counts[s] ?? 0}
                  </span>
                </Stat>
              ))}
            </StatRow>
            <div
              aria-label={`${monitors.length} monitors by status`}
              className="flex h-6 gap-0.5"
              role="img"
            >
              {monitors.map((m) => (
                <span
                  className={cn(
                    "min-w-0.5 flex-1 rounded-xs",
                    TONE_DOT[statusMeta(m.status).tone]
                  )}
                  key={m.id}
                  title={`${m.name}: ${statusMeta(m.status).label}`}
                />
              ))}
            </div>
          </Section>
          <Section title="Monitors">
            <div className="overflow-hidden rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Monitor</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">24h uptime</TableHead>
                    <TableHead className="text-right">Latency</TableHead>
                    <TableHead className="text-right">Last check</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {monitors.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="w-1/2 max-w-0">
                        <Link
                          className="font-medium hover:underline"
                          params={{ id: m.id }}
                          to="/monitors/$id"
                        >
                          {m.name}
                        </Link>
                        <div className="text-muted-foreground mt-1 flex items-center gap-2 truncate font-mono text-xs">
                          <Badge variant="secondary">{m.type}</Badge>
                          {m.managed ? (
                            <Badge variant="secondary">
                              {m.discoveredKey ? "docker" : "yaml"}
                            </Badge>
                          ) : null}
                          <span className="truncate">{m.target}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={m.status} />
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatUptime(m.uptime24h)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatLatency(m.lastLatencyMs)}
                      </TableCell>
                      <TableCell
                        className="text-muted-foreground text-right"
                        title={m.lastMessage ?? undefined}
                      >
                        {relativeTime(m.lastCheckedAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Section>
        </div>
      )}
    </>
  );
};

export const Route = createFileRoute("/_app/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(monitorsQuery),
  head: () => ({ meta: [{ title: "Monitors · Warppulse" }] }),
  component: MonitorsPage,
});
