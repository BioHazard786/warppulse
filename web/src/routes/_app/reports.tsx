import { IconCalendar, IconMoodSmile, IconPrinter } from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  XAxis,
  YAxis,
} from "recharts";
import { z } from "zod";

import {
  EmptyState,
  PageHeader,
  Section,
  Stat,
  StatGrid,
} from "@/components/status";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { ChartConfig } from "@/components/ui/chart";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatLatency, formatUptime } from "@/lib/format";
import { slaQuery } from "@/lib/queries";

const incidentsConfig = {
  count: { color: "var(--chart-2)", label: "Incidents" },
} satisfies ChartConfig;
const downtimeConfig = {
  downtimeMinutes: { color: "var(--down)", label: "Downtime (min)" },
} satisfies ChartConfig;

/** Tier colour for an uptime figure, as a CSS variable from the status palette. */
const tierFill = (uptime: number | null) => {
  if (uptime === null) {
    return "var(--pending)";
  }
  if (uptime >= 99.9) {
    return "var(--up)";
  }
  return uptime >= 95 ? "var(--degraded)" : "var(--down)";
};

const lastMonth = () => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
};

const ReportsPage = () => {
  const { month } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { data } = useSuspenseQuery(slaQuery(month));
  const label = new Intl.DateTimeFormat(undefined, {
    month: "long",
    timeZone: "UTC",
    year: "numeric",
  }).format(new Date(`${month}-01T00:00:00Z`));
  const worst = data.monitors
    .filter((m) => m.downtimeMinutes > 0)
    .toSorted((a, b) => b.downtimeMinutes - a.downtimeMinutes);
  let totalDowntime = 0;
  let totalIncidents = 0;
  for (const m of data.monitors) {
    totalDowntime += m.downtimeMinutes;
    totalIncidents += m.incidents;
  }
  return (
    <>
      <PageHeader
        actions={
          <ButtonGroup className="print:hidden">
            <InputGroup>
              <InputGroupAddon>
                <IconCalendar />
              </InputGroupAddon>
              <InputGroupInput
                aria-label="Month"
                id="month"
                onChange={(e) =>
                  e.target.value &&
                  navigate({ search: { month: e.target.value } })
                }
                type="month"
                value={month}
              />
            </InputGroup>
            <Button onClick={() => window.print()} variant="outline">
              <IconPrinter data-icon="inline-start" />
              Print / PDF
            </Button>
          </ButtonGroup>
        }
        description={`${data.monitors.length} monitors in this workspace`}
        title={`SLA report · ${label}`}
      />
      <StatGrid className="mb-10">
        <Stat label="Overall uptime">{formatUptime(data.overallUptime)}</Stat>
        <Stat label="Incident downtime">{totalDowntime} min</Stat>
        <Stat label="Incidents">{totalIncidents}</Stat>
        <Stat label="Monitors">{data.monitors.length}</Stat>
      </StatGrid>
      <div className="mb-10 grid gap-10 lg:grid-cols-2">
        <Section aside="worst first" title="Where the downtime went">
          {worst.length === 0 ? (
            <EmptyState icon={IconMoodSmile} title="No incident downtime">
              No incidents were recorded in {label}.
            </EmptyState>
          ) : (
            <ChartContainer
              className="aspect-auto h-56 w-full"
              config={downtimeConfig}
            >
              <BarChart
                accessibilityLayer
                data={worst}
                layout="vertical"
                margin={{ right: 48 }}
              >
                <XAxis hide type="number" />
                <YAxis
                  axisLine={false}
                  dataKey="name"
                  tickLine={false}
                  type="category"
                  width={120}
                />
                <ChartTooltip content={<ChartTooltipContent hideIndicator />} />
                <Bar dataKey="downtimeMinutes" radius={4}>
                  {worst.map((m) => (
                    <Cell fill={tierFill(m.uptime)} key={m.id} />
                  ))}
                  <LabelList
                    className="fill-muted-foreground font-mono"
                    dataKey="downtimeMinutes"
                    fontSize={11}
                    formatter={(v) => `${String(v)}m`}
                    position="right"
                  />
                </Bar>
              </BarChart>
            </ChartContainer>
          )}
        </Section>
        <Section aside={`12 months to ${label}`} title="Incidents per month">
          <ChartContainer
            className="aspect-auto h-56 w-full"
            config={incidentsConfig}
          >
            <BarChart accessibilityLayer data={data.incidentsByMonth}>
              <defs>
                <linearGradient id="incident-bar" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-count)" />
                  <stop
                    offset="100%"
                    stopColor="var(--color-count)"
                    stopOpacity={0.35}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="2 4" vertical={false} />
              <XAxis
                axisLine={false}
                dataKey="month"
                tickLine={false}
                tickMargin={8}
              />
              <YAxis
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                width={28}
              />
              <ChartTooltip content={<ChartTooltipContent hideIndicator />} />
              <Bar
                dataKey="count"
                fill="url(#incident-bar)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ChartContainer>
        </Section>
      </div>
      <Section title="By monitor">
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Monitor</TableHead>
                <TableHead className="text-right">Uptime</TableHead>
                <TableHead className="text-right">Downtime</TableHead>
                <TableHead className="text-right">Incidents</TableHead>
                <TableHead className="text-right">p95</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.monitors.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">{m.name}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {formatUptime(m.uptime)}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {m.downtimeMinutes} min
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {m.incidents}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {formatLatency(m.p95)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>
    </>
  );
};

// Property order matters here: TanStack infers search -> deps -> loader types top to bottom.
export const Route = createFileRoute("/_app/reports")({
  validateSearch: z.object({
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/u)
      .catch(lastMonth),
  }),
  loaderDeps: ({ search }) => ({ month: search.month }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(slaQuery(deps.month)),
  head: () => ({ meta: [{ title: "SLA report · Warppulse" }] }),
  component: ReportsPage,
});
