// Client-safe display helpers shared by the dashboard and status pages.
export type Tone =
  | "up"
  | "down"
  | "degraded"
  | "maintenance"
  | "pending"
  | "paused";

const STATUS: Record<string, { label: string; tone: Tone }> = {
  degraded: { label: "Degraded", tone: "degraded" },
  down: { label: "Down", tone: "down" },
  maintenance: { label: "Maintenance", tone: "maintenance" },
  paused: { label: "Paused", tone: "paused" },
  pending: { label: "Pending", tone: "pending" },
  up: { label: "Up", tone: "up" },
};

export const statusMeta = (status: string) => STATUS[status] ?? STATUS.pending;

const INCIDENT = {
  acknowledged: { label: "Identified", tone: "degraded" },
  open: { label: "Investigating", tone: "down" },
  resolved: { label: "Resolved", tone: "up" },
} as const;

/** Incident states in the status colours; an unknown state reads as open. */
export const incidentMeta = (status: string) =>
  INCIDENT[status as keyof typeof INCIDENT] ?? INCIDENT.open;

export const TONE_DOT: Record<Tone, string> = {
  degraded: "bg-degraded",
  down: "bg-down",
  maintenance: "bg-maintenance",
  paused: "bg-paused",
  pending: "bg-pending",
  up: "bg-up",
};

/** Badge colours per tone, in shadcn's custom badge style: soft fill, strong text. */
export const TONE_BADGE: Record<Tone, string> = {
  degraded: "bg-degraded/15 text-degraded-ink dark:bg-degraded/20",
  down: "bg-down/10 text-down-ink dark:bg-down/20",
  maintenance: "bg-maintenance/10 text-maintenance-ink dark:bg-maintenance/20",
  paused: "bg-secondary text-secondary-foreground",
  pending: "bg-secondary text-secondary-foreground",
  up: "bg-up/10 text-up-ink dark:bg-up/20",
};

export const formatUptime = (pct: number | null | undefined) =>
  pct === null || pct === undefined ? "—" : `${Number(pct.toFixed(2))}%`;

const MS_PER_SECOND = 1000;
export const formatLatency = (ms: number | null | undefined) => {
  if (ms === null || ms === undefined) {
    return "—";
  }
  return ms >= MS_PER_SECOND
    ? `${Number((ms / MS_PER_SECOND).toFixed(2))} s`
    : `${Math.round(ms)} ms`;
};

export type DayState =
  | "degraded"
  | "maintenance"
  | "nodata"
  | "operational"
  | "outage";

const OPERATIONAL_PCT = 99.9;
const DEGRADED_PCT = 95;

/** Grade of one bucket; `maintenance` is the percentage of it covered by planned windows. */
export const dayState = ({
  maintenance = 0,
  uptime,
}: {
  maintenance?: number;
  uptime: number | null;
}): DayState => {
  if (uptime !== null && uptime + maintenance < DEGRADED_PCT) {
    return "outage";
  }
  if (maintenance > 0) {
    return "maintenance";
  }
  if (uptime === null) {
    return "nodata";
  }
  return uptime >= OPERATIONAL_PCT ? "operational" : "degraded";
};

export const DAY_STATE: Record<DayState, { className: string; label: string }> =
  {
    degraded: { className: "bg-degraded", label: "Degraded" },
    maintenance: { className: "bg-maintenance", label: "Maintenance" },
    nodata: { className: "bg-pending", label: "No data" },
    operational: { className: "bg-up", label: "Operational" },
    outage: { className: "bg-down", label: "Outage" },
  };

const UNITS = [
  { ms: 86_400_000, suffix: "d" },
  { ms: 3_600_000, suffix: "h" },
  { ms: 60_000, suffix: "m" },
] as const;

export const relativeTime = (
  ts: number | Date | null | undefined,
  now = Date.now()
) => {
  if (ts === null || ts === undefined) {
    return "never";
  }
  const diff = now - (ts instanceof Date ? ts.getTime() : ts);
  for (const unit of UNITS) {
    const n = Math.floor(Math.abs(diff) / unit.ms);
    if (n > 0) {
      return diff > 0 ? `${n}${unit.suffix} ago` : `in ${n}${unit.suffix}`;
    }
  }
  return "just now";
};

/** "2d 2h": the two largest units, at least a minute. */
export const formatDuration = (ms: number) => {
  let rest = Math.max(ms, 60_000);
  const parts: string[] = [];
  for (const unit of UNITS) {
    const n = Math.floor(rest / unit.ms);
    rest -= n * unit.ms;
    if (n > 0) {
      parts.push(`${n}${unit.suffix}`);
    }
  }
  return parts.slice(0, 2).join(" ");
};

export const parseTags = (text: string) => [
  ...new Set(
    text
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
  ),
];

export const parseHeaders = (
  text: string
): { error?: string; headers?: Record<string, string> } => {
  const headers: Record<string, string> = {};
  const lines = text.split("\n");
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line) {
      continue;
    }
    const idx = line.indexOf(":");
    if (idx <= 0) {
      return { error: `Header on line ${i + 1} must look like "Name: value"` };
    }
    headers[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return { headers };
};

export const headersToText = (headers: Record<string, string>) =>
  Object.entries(headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");

export interface ChartRow {
  /** Checks that failed in this bucket. */
  failed: number;
  label: string;
  p50: number | null;
  p95: number | null;
  ts: number;
  uptime: number | null;
}

// am/pm with no leading zero ("8:25 pm"); dateStyle/timeStyle can't drop it.
export const CLOCK = {
  hour: "numeric",
  hour12: true,
  minute: "2-digit",
} as const;

/** Axis label format for a chart range: times for short ranges, dates for long ones. */
export const chartLabelFormat = (range: "24h" | "7d" | "30d" | "90d") =>
  range === "24h" || range === "7d"
    ? new Intl.DateTimeFormat(undefined, {
        ...CLOCK,
        day: range === "7d" ? "numeric" : undefined,
        month: range === "7d" ? "short" : undefined,
      })
    : new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

export const toChartRows = (
  points: {
    p50: number | null;
    p95: number | null;
    total?: number;
    ts: number;
    up?: number;
    uptime: number | null;
  }[],
  range: "24h" | "7d" | "30d" | "90d"
): ChartRow[] => {
  const fmt = chartLabelFormat(range);
  return points.map((p) => ({
    failed: (p.total ?? 0) - (p.up ?? 0),
    label: fmt.format(p.ts),
    p50: p.p50,
    p95: p.p95,
    ts: p.ts,
    uptime: p.uptime,
  }));
};

interface BucketStats {
  p50: number | null;
  p95: number | null;
  total: number;
  up: number;
}

const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
};

/** Headline numbers for a range: uptime is weighted by checks, not averaged per bucket. */
export const summarize = (points: BucketStats[]) => {
  let total = 0;
  let up = 0;
  let worst = 0;
  const p50s: number[] = [];
  for (const p of points) {
    total += p.total;
    up += p.up;
    worst = Math.max(worst, p.p95 ?? 0);
    if (p.p50 !== null) {
      p50s.push(p.p50);
    }
  }
  return {
    failed: total - up,
    median: median(p50s),
    total,
    uptime: total ? (up / total) * 100 : null,
    worst: worst || null,
  };
};

const NON_SLUG = /[^a-z\d]+/gu;
const EDGE_DASHES = /^-|-$/gu;

export const slugify = (name: string) =>
  name.toLowerCase().replaceAll(NON_SLUG, "-").replaceAll(EDGE_DASHES, "") ||
  "workspace";
