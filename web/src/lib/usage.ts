// How full a host is, from one engine snapshot, and from where that needs attention.
import type { Tone } from "./format";

/** hostinfo.Snapshot (engine/internal/hostinfo). */
export interface HostSnapshot {
  container?: string;
  cpuPct?: number;
  diskPath?: string;
  diskUsedPct?: number;
  errors?: string[];
  load1?: number;
  load5?: number;
  load15?: number;
  logs?: string[];
  memTotalMb?: number;
  memUsedPct?: number;
}

export interface Usage {
  color: string;
  detail: string;
  label: string;
  percent: number;
}

const HIGH = 75;
const CRITICAL = 90;
const MB_PER_GB = 1024;

const gb = (mb: number) => (mb / MB_PER_GB).toFixed(1);

/** The engine sends 0 for a reading that failed and names it in errors ("disk: permission denied"). */
export const wasRead = (snap: HostSnapshot, what: string) =>
  !snap.errors?.some((e) => e.startsWith(`${what}: `));

/** The readings a snapshot has; none when the agent took no snapshot at all (it then names no disk). */
export const usageOf = (snap: HostSnapshot): Usage[] => {
  if (!snap.diskPath) {
    return [];
  }
  const memPct = snap.memUsedPct ?? 0;
  const memTotal = snap.memTotalMb ?? 0;
  return [
    {
      color: "var(--chart-1)",
      detail: "in use",
      label: "CPU",
      percent: snap.cpuPct ?? 0,
    },
    {
      color: "var(--chart-2)",
      detail: `${gb((memTotal * memPct) / 100)} of ${gb(memTotal)} GB`,
      label: "Memory",
      percent: memPct,
    },
    {
      color: "var(--chart-3)",
      detail: `used on ${snap.diskPath}`,
      label: "Disk",
      percent: snap.diskUsedPct ?? 0,
    },
  ].filter((u) => wasRead(snap, u.label.toLowerCase()));
};

export const usageLevel = (percent: number): { label: string; tone: Tone } => {
  if (percent >= CRITICAL) {
    return { label: "critical", tone: "down" };
  }
  return percent >= HIGH
    ? { label: "high", tone: "degraded" }
    : { label: "ok", tone: "up" };
};

/** The fullest resource as a badge ("Disk critical"), or null while nothing needs attention. */
export const usageAlert = (usage: Usage[]) => {
  const [worst] = usage.toSorted((a, b) => b.percent - a.percent);
  const level = usageLevel(worst?.percent ?? 0);
  return level.tone === "up"
    ? null
    : { label: `${worst?.label} ${level.label}`, status: level.tone };
};
