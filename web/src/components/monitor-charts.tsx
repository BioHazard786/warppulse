import { IconAlertTriangle } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";

import { Section, Stat, StatGrid } from "@/components/status";
import { StatusBars, StatusBarsLegend } from "@/components/status-bars";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  chartLabelFormat,
  formatLatency,
  formatUptime,
  summarize,
  toChartRows,
} from "@/lib/format";
import type { ChartRow } from "@/lib/format";
import { locationSeriesQuery, seriesQuery } from "@/lib/queries";
import type { Range } from "@/lib/queries";

const RANGES: Range[] = ["24h", "7d", "30d", "90d"];
const isRange = (v: unknown): v is Range => RANGES.includes(v as Range);

const pulseConfig = {
  p50: { color: "var(--chart-1)", label: "p50" },
  p95: { color: "var(--chart-1)", label: "p95" },
} satisfies ChartConfig;

/** Headroom above the slowest p95 so the trace never touches the top edge. */
const HEADROOM = 1.15;

type PulseRow = ChartRow & {
  band: [number, number] | null;
  outage: number | null;
};

const PulseTooltip = ({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: PulseRow }[];
}) => {
  const row = payload?.[0]?.payload;
  if (!(active && row)) {
    return null;
  }
  return (
    <div className="bg-background grid min-w-40 gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs shadow-xl">
      <span className="font-medium">{row.label}</span>
      <span className="flex justify-between gap-4">
        <span className="text-muted-foreground">p50</span>
        <span className="font-mono tabular-nums">{formatLatency(row.p50)}</span>
      </span>
      <span className="flex justify-between gap-4">
        <span className="text-muted-foreground">p95</span>
        <span className="font-mono tabular-nums">{formatLatency(row.p95)}</span>
      </span>
      <span className="flex justify-between gap-4">
        <span className="text-muted-foreground">uptime</span>
        <span className="font-mono tabular-nums">
          {formatUptime(row.uptime)}
        </span>
      </span>
      {row.failed > 0 ? (
        <span className="text-foreground flex items-center gap-1.5 border-t pt-1.5">
          <IconAlertTriangle className="text-down size-3.5" />
          {row.failed} failed {row.failed === 1 ? "check" : "checks"}
        </span>
      ) : null}
    </div>
  );
};

const PulseLegend = () => (
  <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs">
    <li className="flex items-center gap-1.5">
      <span className="bg-chart-1 h-0.5 w-4 rounded-full" /> p50
    </li>
    <li className="flex items-center gap-1.5">
      <span className="border-chart-1 w-4 border-t border-dashed" /> p95
    </li>
    <li className="flex items-center gap-1.5">
      <span className="bg-chart-1/25 h-2.5 w-4 rounded-xs" /> spread
    </li>
    <li className="flex items-center gap-1.5">
      <span className="bg-down/25 h-2.5 w-4 rounded-xs" /> failed checks
    </li>
  </ul>
);

/** Oscilloscope-style trace: p50 line, p50→p95 band, outage columns, median baseline. */
const PulseChart = ({
  medianMs,
  rows,
}: {
  medianMs: number | null;
  rows: ChartRow[];
}) => {
  const top = Math.ceil(
    Math.max(1, ...rows.map((r) => r.p95 ?? r.p50 ?? 0)) * HEADROOM
  );
  const data: PulseRow[] = rows.map((r) => ({
    ...r,
    band: r.p50 === null || r.p95 === null ? null : [r.p50, r.p95],
    outage: r.failed > 0 ? top : null,
  }));
  return (
    <ChartContainer className="aspect-auto h-64 w-full" config={pulseConfig}>
      <ComposedChart
        accessibilityLayer
        barCategoryGap={0}
        data={data}
        margin={{ left: 0, right: 8, top: 8 }}
      >
        <defs>
          <linearGradient id="pulse-band" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.05} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="2 4" vertical={false} />
        <XAxis
          axisLine={false}
          dataKey="label"
          minTickGap={48}
          tickLine={false}
          tickMargin={8}
        />
        <YAxis
          axisLine={false}
          domain={[0, top]}
          tickFormatter={(v: number) => formatLatency(v)}
          tickLine={false}
          width={64}
        />
        <ChartTooltip
          content={<PulseTooltip />}
          cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
        />
        <Bar
          dataKey="outage"
          fill="var(--down)"
          fillOpacity={0.16}
          isAnimationActive={false}
        />
        <Area
          connectNulls={false}
          dataKey="band"
          fill="url(#pulse-band)"
          stroke="none"
          type="monotone"
        />
        <Line
          connectNulls={false}
          dataKey="p95"
          dot={false}
          stroke="var(--color-p95)"
          strokeDasharray="3 3"
          strokeOpacity={0.7}
          strokeWidth={1}
          type="monotone"
        />
        <Line
          activeDot={{
            fill: "var(--color-p50)",
            r: 4,
            stroke: "var(--background)",
            strokeWidth: 2,
          }}
          connectNulls={false}
          dataKey="p50"
          dot={false}
          stroke="var(--color-p50)"
          strokeWidth={2}
          type="monotone"
        />
        {medianMs === null ? null : (
          <ReferenceLine
            label={{
              fill: "var(--muted-foreground)",
              fontSize: 11,
              position: "insideTopLeft",
              value: `median ${formatLatency(medianMs)}`,
            }}
            stroke="var(--muted-foreground)"
            strokeDasharray="6 4"
            strokeOpacity={0.6}
            y={medianMs}
          />
        )}
      </ComposedChart>
    </ChartContainer>
  );
};

const Availability = ({
  range,
  rows,
  summary,
}: {
  range: Range;
  rows: ChartRow[];
  summary: ReturnType<typeof summarize>;
}) => (
  <div className="grid gap-3">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <span className="font-pixel text-5xl leading-none tabular-nums">
          {formatUptime(summary.uptime)}
        </span>
        <span className="text-muted-foreground text-xs">
          {summary.failed > 0
            ? `${summary.failed} of ${summary.total} checks failed`
            : `${summary.total} checks, none failed`}
        </span>
      </div>
      <StatusBarsLegend />
    </div>
    <StatusBars
      className="h-10"
      days={rows.map((r) => ({ ...r, latencyMs: r.p50 }))}
      format={chartLabelFormat(range)}
      label="Uptime"
    />
    <div className="text-muted-foreground flex justify-between text-xs">
      <span>{rows[0]?.label}</span>
      <span>{rows.at(-1)?.label}</span>
    </div>
  </div>
);

// Same order as --chart-1..5; a location's colour follows its index, never its rank.
const SERIES_BG = [
  "bg-chart-1",
  "bg-chart-2",
  "bg-chart-3",
  "bg-chart-4",
  "bg-chart-5",
] as const;
const SERIES = SERIES_BG.length;
// Chart keys become CSS variables (--color-<key>), so locations like "eu.west" get index keys.
const keyOf = (i: number) => `loc${i}`;
// shortcut: locations past the 5th draw in muted ink (identity via the table only); fold to "Other" if fleets grow.
const colorOf = (i: number) =>
  i < SERIES ? `var(--chart-${i + 1})` : "var(--muted-foreground)";

/** p50 per agent location; only rendered for monitors checked from agents. */
const LocationChart = ({
  monitorId,
  range,
}: {
  monitorId: string;
  range: Range;
}) => {
  const { data } = useQuery(locationSeriesQuery(monitorId, range));
  if (!data?.locations.length) {
    return null;
  }
  const fmt = chartLabelFormat(range);
  const rows = data.points.map((p) => ({
    label: fmt.format(p.ts),
    ...Object.fromEntries(
      data.locations.map((l, i) => [
        keyOf(i),
        (p as Record<string, number | null>)[l],
      ])
    ),
  }));
  const config = Object.fromEntries(
    data.locations.map((l, i) => [keyOf(i), { color: colorOf(i), label: l }])
  ) satisfies ChartConfig;
  const indexOf = new Map(data.locations.map((l, i) => [l, i]));
  return (
    <Section title="By location">
      <ChartContainer className="aspect-auto h-56 w-full" config={config}>
        <LineChart accessibilityLayer data={rows} margin={{ right: 8, top: 8 }}>
          <CartesianGrid strokeDasharray="2 4" vertical={false} />
          <XAxis
            axisLine={false}
            dataKey="label"
            minTickGap={48}
            tickLine={false}
            tickMargin={8}
          />
          <YAxis
            axisLine={false}
            tickFormatter={(v: number) => formatLatency(v)}
            tickLine={false}
            width={64}
          />
          <ChartTooltip content={<ChartTooltipContent indicator="line" />} />
          <ChartLegend content={<ChartLegendContent />} />
          {data.locations.map((l, i) => (
            <Line
              activeDot={{ r: 4, stroke: "var(--background)", strokeWidth: 2 }}
              connectNulls={false}
              dataKey={keyOf(i)}
              dot={false}
              key={l}
              stroke={`var(--color-${keyOf(i)})`}
              strokeWidth={i < SERIES ? 2 : 1}
              type="monotone"
            />
          ))}
        </LineChart>
      </ChartContainer>
      <div className="overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Location</TableHead>
              <TableHead className="text-right">p50</TableHead>
              <TableHead className="text-right">p95</TableHead>
              <TableHead className="text-right">Uptime</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.summary.map((l) => (
              <TableRow key={l.location}>
                <TableCell>
                  <span className="flex items-center gap-2">
                    <span
                      className={cn(
                        "size-2.5 rounded-xs",
                        SERIES_BG[indexOf.get(l.location) ?? SERIES] ??
                          "bg-muted-foreground"
                      )}
                    />
                    {l.location}
                  </span>
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {formatLatency(l.p50)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {formatLatency(l.p95)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {formatUptime(l.uptime)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Section>
  );
};

export const MonitorCharts = ({ monitorId }: { monitorId: string }) => {
  const [range, setRange] = useState<Range>("24h");
  const { data, isPending } = useQuery(seriesQuery(monitorId, range));
  const rows = data ? toChartRows(data, range) : [];
  const summary = summarize(data ?? []);

  return (
    <div className="grid gap-10">
      <div className="flex flex-col gap-3">
        <ToggleGroup
          aria-label="Time range"
          className="self-end"
          onValueChange={(v) => isRange(v[0]) && setRange(v[0])}
          spacing={0}
          value={[range]}
          variant="outline"
        >
          {RANGES.map((r) => (
            <ToggleGroupItem className="font-mono text-xs" key={r} value={r}>
              {r}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <StatGrid>
          <Stat label={`Uptime · ${range}`}>
            {formatUptime(summary.uptime)}
          </Stat>
          <Stat label="Median p50">{formatLatency(summary.median)}</Stat>
          <Stat label="Worst p95">{formatLatency(summary.worst)}</Stat>
          <Stat label="Failed">{summary.failed}</Stat>
        </StatGrid>
      </div>
      <Section aside={<PulseLegend />} title="Response time">
        {isPending ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <PulseChart medianMs={summary.median} rows={rows} />
        )}
      </Section>
      <Section title="Availability">
        {isPending ? (
          <Skeleton className="h-28 w-full" />
        ) : (
          <Availability range={range} rows={rows} summary={summary} />
        )}
      </Section>
      <LocationChart monitorId={monitorId} range={range} />
    </div>
  );
};
