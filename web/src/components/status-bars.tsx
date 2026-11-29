import { cn } from "cn";
import { useRef, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent,
  PointerEvent,
  ReactNode,
} from "react";

import { DAY_STATE, dayState, formatLatency, formatUptime } from "@/lib/format";
import type { DayState } from "@/lib/format";

export interface StatusBar {
  latencyMs?: number | null;
  /** Percentage of the bucket covered by planned maintenance. */
  maintenance?: number;
  ts: number;
  uptime: number | null;
}

// Buckets are UTC days; a fixed locale keeps server and client markup identical.
const utcDay = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };

/** One bar per bucket, coloured by its state, with a detail card on hover, touch or arrow keys. */
export const StatusBars = ({
  barClassName,
  className,
  days,
  detail,
  format = utcDay,
  label,
}: {
  /** Per-bar classes, e.g. to drop the oldest bars on small screens. */
  barClassName?: (index: number) => string | undefined;
  className?: string;
  days: StatusBar[];
  /** Extra lines for the detail card of one bucket. */
  detail?: (day: StatusBar) => ReactNode;
  format?: Intl.DateTimeFormat;
  label: string;
}) => {
  const [active, setActive] = useState<{ center: number; index: number }>();
  const bars = useRef<HTMLDivElement>(null);

  const show = (bar: HTMLElement, index: number) =>
    setActive({ center: bar.offsetLeft + bar.offsetWidth / 2, index });
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const bar = e.target as HTMLElement;
    if (bar.dataset.index) {
      show(bar, Number(bar.dataset.index));
    }
  };
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = STEP[e.key];
    if (!step) {
      return;
    }
    e.preventDefault();
    const next = (active?.index ?? days.length) + step;
    const bar = bars.current?.children[next] as HTMLElement | undefined;
    // Bars dropped on small screens have no width and cannot be picked.
    if (bar?.offsetWidth) {
      show(bar, next);
    }
  };

  const day = active && days[active.index];
  const state = day && DAY_STATE[dayState(day)];

  return (
    <div className="relative">
      <div
        aria-label={`${label}: history, newest on the right`}
        aria-valuemax={days.length - 1}
        aria-valuemin={0}
        aria-valuenow={active?.index ?? days.length - 1}
        aria-valuetext={
          day && state
            ? `${format.format(day.ts)}: ${state.label}, ${formatUptime(day.uptime)}`
            : `${days.length} periods, use the arrow keys to inspect`
        }
        className={cn(
          "focus-visible:ring-ring/50 relative flex h-9 touch-pan-y items-stretch rounded-md outline-none focus-visible:ring-3",
          className
        )}
        onBlur={() => setActive(undefined)}
        onKeyDown={move}
        onPointerDown={pick}
        onPointerLeave={() => setActive(undefined)}
        onPointerMove={pick}
        ref={bars}
        role="slider"
        tabIndex={0}
      >
        {days.map((d, i) => (
          <span
            className={cn(
              "flex min-w-0 flex-1 px-px transition-opacity first:pl-0 last:pr-0",
              active && active.index !== i && "opacity-45",
              barClassName?.(i)
            )}
            data-index={i}
            key={d.ts}
          >
            <span
              className={cn(
                "pointer-events-none w-full rounded-xs",
                DAY_STATE[dayState(d)].className
              )}
            />
          </span>
        ))}
      </div>
      {active && day && state ? (
        <div
          aria-hidden
          className="bg-popover text-popover-foreground pointer-events-none absolute bottom-full left-[clamp(7rem,var(--x),calc(100%-7rem))] z-20 mb-2 w-56 -translate-x-1/2 overflow-hidden rounded-lg border text-sm shadow-lg"
          style={{ "--x": `${active.center}px` } as CSSProperties}
        >
          <p className="text-muted-foreground border-b px-3 py-2 text-xs">
            {format.format(day.ts)}
          </p>
          <div className="flex flex-col gap-1 px-3 py-2">
            <p className="flex items-center gap-2 font-medium">
              <span className={cn("size-2 rounded-full", state.className)} />
              {state.label}
              <span className="ml-auto tabular-nums">
                {formatUptime(day.uptime)}
              </span>
            </p>
            {typeof day.latencyMs === "number" ? (
              <p className="text-muted-foreground text-xs">
                {formatLatency(day.latencyMs)} response time
              </p>
            ) : null}
            {detail?.(day)}
          </div>
        </div>
      ) : null}
    </div>
  );
};

const LEGEND: DayState[] = ["operational", "degraded", "outage", "maintenance"];

export const StatusBarsLegend = ({ className }: { className?: string }) => (
  <ul
    className={cn(
      "text-muted-foreground flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm",
      className
    )}
  >
    {LEGEND.map((state) => (
      <li className="flex items-center gap-1.5" key={state}>
        <span
          className={cn("size-2 rounded-full", DAY_STATE[state].className)}
        />
        {DAY_STATE[state].label}
      </li>
    ))}
  </ul>
);
