import {
  IconAlertTriangle,
  IconCheck,
  IconChevronDown,
  IconLock,
  IconMoodSmile,
  IconTool,
  IconX,
} from "@tabler/icons-react";
import { useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { useEffect, useState } from "react";
import type { CSSProperties, FormEvent } from "react";

import { EntityAvatar } from "@/components/entity-avatar";
import { EventTimeline } from "@/components/event-timeline";
import type { TimelineEntry } from "@/components/event-timeline";
import { PasswordInput } from "@/components/password-input";
import { SiteFooter } from "@/components/site-footer";
import {
  EmptyState,
  FormError,
  LabeledField,
  Stat,
  StatGrid,
  StatusBadge,
  StatusDot,
  SubmitButton,
} from "@/components/status";
import { StatusBars, StatusBarsLegend } from "@/components/status-bars";
import type { StatusBar } from "@/components/status-bars";
import { SubscribePopover } from "@/components/subscribe-popover";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { FieldGroup } from "@/components/ui/field";
import { When } from "@/components/when";
import {
  formatDuration,
  formatLatency,
  formatUptime,
  incidentMeta,
  relativeTime,
  TONE_BADGE,
} from "@/lib/format";
import type { Tone } from "@/lib/format";
import { useAction } from "@/lib/use-action";
import type { PublicStatus as Status } from "@/server/domain/status-pages";
import { unlockStatusPageFn } from "@/server/functions/public";

type Component = Status["groups"][number]["components"][number];
type Incident = Status["incidents"][number];
type Window = Status["windows"][number];

const DAY = 86_400_000;
const REFRESH_MS = 60_000;
const RECENT_DAYS = 14;

const OVERALL = {
  degraded: {
    glow: "from-degraded/15",
    icon: IconAlertTriangle,
    text: "Some systems are degraded",
    tile: "bg-degraded",
  },
  maintenance: {
    glow: "from-maintenance/15",
    icon: IconTool,
    text: "Maintenance in progress",
    tile: "bg-maintenance",
  },
  operational: {
    glow: "from-up/15",
    icon: IconCheck,
    text: "All systems operational",
    tile: "bg-up",
  },
  outage: {
    glow: "from-down/15",
    icon: IconX,
    text: "Some systems are down",
    tile: "bg-down",
  },
} as const;

// What visitors read instead of the dashboard's shorter labels.
const LABELS: Record<Component["status"], string> = {
  degraded: "Degraded",
  down: "Outage",
  maintenance: "Maintenance",
  paused: "Paused",
  pending: "Pending",
  up: "Operational",
};

const SEVERITY: Component["status"][] = [
  "down",
  "degraded",
  "maintenance",
  "pending",
  "paused",
  "up",
];
const worstOf = (components: Component[]) =>
  SEVERITY.find((s) => components.some((c) => c.status === s)) ?? "pending";

const mean = (values: (number | null)[]) => {
  const known = values.filter((v) => v !== null);
  return known.length
    ? known.reduce((sum, v) => sum + v, 0) / known.length
    : null;
};

const Locked = ({ slug, title }: { slug: string; title: string }) => {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const passcode = String(new FormData(e.currentTarget).get("passcode"));
    return run(async () => {
      await unlockStatusPageFn({ data: { passcode, slug } });
      await router.invalidate();
      return;
    });
  };
  return (
    <main className="relative grid min-h-svh place-items-center p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="flex w-full max-w-sm flex-col gap-5">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="bg-muted grid size-12 place-items-center rounded-2xl">
            <IconLock className="size-6" />
          </span>
          <h1 className="font-serif text-2xl tracking-tight text-balance">
            {title}
          </h1>
          <p className="text-muted-foreground text-sm">
            This status page is private.
          </p>
        </div>
        <Card>
          <CardContent>
            <form onSubmit={submit}>
              <FieldGroup>
                <LabeledField htmlFor="passcode" label="Passcode">
                  <PasswordInput
                    autoFocus
                    id="passcode"
                    name="passcode"
                    required
                  />
                </LabeledField>
                <FormError error={error} />
                <SubmitButton busy={busy}>View status</SubmitButton>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
};

/** Average response time per day as a bare line. */
const Sparkline = ({ values }: { values: (number | null)[] }) => {
  const known = values.filter((v) => v !== null);
  if (known.length < 2) {
    return null;
  }
  const max = Math.max(...known);
  const points = known
    .map((v, i) => `${(i / (known.length - 1)) * 100},${22 - (v / max) * 20}`)
    .join(" ");
  return (
    <svg
      aria-hidden
      className="text-chart-1 h-6 w-full"
      preserveAspectRatio="none"
      viewBox="0 0 100 24"
    >
      <polyline
        fill="none"
        points={points}
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};

const Hero = ({ status }: { status: Status }) => {
  const overall = OVERALL[status.overall];
  const components = status.groups.flatMap((g) => g.components);
  const latency = Array.from(
    { length: components[0]?.days.length ?? 0 },
    (_, i) => mean(components.map((c) => c.days[i].latencyMs))
  );
  const last = status.incidents[0];
  return (
    <section
      className={cn(
        "overflow-hidden rounded-3xl border bg-linear-to-b to-transparent",
        overall.glow
      )}
    >
      <div
        className="flex items-center gap-4 px-5 py-8 sm:px-8 sm:py-10"
        role="status"
      >
        <span
          className={cn(
            "text-background grid size-12 shrink-0 place-items-center rounded-2xl sm:size-14",
            overall.tile
          )}
        >
          <overall.icon className="size-7" stroke={2.5} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-serif text-2xl tracking-tight text-balance sm:text-4xl">
            {overall.text}
          </p>
          <p className="text-muted-foreground text-sm">
            Updated <When value={status.generatedAt} />
          </p>
        </div>
      </div>
      <StatGrid className="-mx-px -mb-px rounded-none rounded-b-3xl sm:grid-cols-3">
        <Stat hint="Last 90 days, all components" label="Uptime">
          {formatUptime(mean(components.map((c) => c.uptime)))}
        </Stat>
        <Stat hint={<Sparkline values={latency} />} label="Response time">
          {formatLatency(latency.at(-1))}
        </Stat>
        <Stat
          className="max-sm:col-span-2"
          hint={last ? last.title : "None in the last 90 days"}
          label="Last incident"
        >
          {last ? relativeTime(last.startedAt, status.generatedAt) : "None"}
        </Stat>
      </StatGrid>
    </section>
  );
};

const Affected = ({ names, total }: { names: string[]; total: number }) => {
  if (names.length === 0) {
    return null;
  }
  const shown = names.length === total ? ["All components"] : names;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {shown.map((name) => (
        <li key={name}>
          <Badge variant="secondary">{name}</Badge>
        </li>
      ))}
    </ul>
  );
};

const incidentEntries = (incident: Incident): TimelineEntry[] =>
  incident.updates.toReversed().map((u, i) => ({
    body: u.message,
    id: `${u.createdAt}-${i}`,
    meta: (
      <>
        <When value={u.createdAt} />
        {u.status === "resolved" && incident.resolvedAt
          ? ` (${formatDuration(incident.resolvedAt - incident.startedAt)})`
          : null}
      </>
    ),
    title: incidentMeta(u.status).label,
    tone: incidentMeta(u.status).tone,
  }));

const WINDOW_TITLE = {
  active: "In progress",
  past: "Completed",
  upcoming: "Scheduled",
} as const;

const windowEntries = (w: Window): TimelineEntry[] => [
  {
    id: w.id,
    meta: (
      <>
        <When value={w.startsAt} /> to <When value={w.endsAt} /> (
        {formatDuration(w.endsAt - w.startsAt)})
      </>
    ),
    title: WINDOW_TITLE[w.state],
    tone: "maintenance",
  },
];

const NOTICE: Partial<Record<Tone, string>> = {
  degraded: "border-degraded/40 bg-degraded/10",
  down: "border-down/30 bg-down/10",
  maintenance: "border-maintenance/30 bg-maintenance/10",
};

/** Something happening right now, above everything else. */
const Notice = ({
  affected,
  entries,
  title,
  tone,
  total,
}: {
  affected: string[];
  entries: TimelineEntry[];
  title: string;
  tone: Tone;
  total: number;
}) => (
  <article
    className={cn("flex flex-col gap-4 rounded-2xl border p-5", NOTICE[tone])}
  >
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2.5 font-medium">
        <StatusDot className="size-2.5" status={tone} />
        {title}
      </h2>
      <Affected names={affected} total={total} />
    </div>
    <EventTimeline entries={entries} />
  </article>
);

const onDay = (incident: Incident, ts: number) =>
  incident.startedAt < ts + DAY && (incident.resolvedAt ?? Infinity) >= ts;

// Phones show 30 days, tablets 60, everything else the full 90.
const barClassName = (index: number) => {
  if (index < 30) {
    return "max-md:hidden";
  }
  return index < 60 ? "max-sm:hidden" : undefined;
};

const ComponentRow = ({
  component: c,
  incidents,
}: {
  component: Component;
  incidents: Incident[];
}) => {
  const own = incidents.filter((i) => i.affected.includes(c.name));
  const detail = (day: StatusBar) =>
    own
      .filter((i) => onDay(i, day.ts))
      .map((i) => (
        <p className="text-muted-foreground truncate text-xs" key={i.id}>
          {i.title}
          {i.resolvedAt
            ? `, ${formatDuration(i.resolvedAt - i.startedAt)}`
            : ", ongoing"}
        </p>
      ));
  return (
    <li className="flex flex-col gap-2.5 py-5 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2.5">
        <StatusDot status={c.status} />
        <span className="truncate font-medium">{c.name}</span>
        <span className="text-muted-foreground ml-auto shrink-0 text-sm tabular-nums">
          {formatUptime(c.uptime)}
          <span className="max-sm:hidden"> uptime</span>
        </span>
        <StatusBadge label={LABELS[c.status]} status={c.status} />
      </div>
      <StatusBars
        barClassName={barClassName}
        days={c.days}
        detail={detail}
        label={c.name}
      />
    </li>
  );
};

const ComponentList = ({
  components,
  incidents,
}: {
  components: Component[];
  incidents: Incident[];
}) => (
  <ul className="flex flex-col divide-y">
    {components.map((c, i) => (
      // Two monitors may share a public name, so position is part of the key.
      // oxlint-disable-next-line react/no-array-index-key
      <ComponentRow
        component={c}
        incidents={incidents}
        key={`${c.name}-${i}`}
      />
    ))}
  </ul>
);

const SystemStatus = ({ status }: { status: Status }) => (
  <section
    aria-labelledby="system-status"
    className="bg-card flex flex-col gap-6 rounded-3xl border p-5 sm:p-8"
  >
    <div className="flex items-center justify-between gap-3">
      <h2 className="font-serif text-xl" id="system-status">
        System status
      </h2>
      <span className="text-muted-foreground text-sm">
        <span className="sm:hidden">Last 30 days</span>
        <span className="max-sm:hidden md:hidden">Last 60 days</span>
        <span className="max-md:hidden">Last 90 days</span>
      </span>
    </div>
    <div className="flex flex-col gap-8">
      {status.groups.map((g) =>
        g.name ? (
          <Collapsible className="flex flex-col gap-5" defaultOpen key={g.name}>
            <CollapsibleTrigger className="group/trigger bg-muted/60 hover:bg-muted focus-visible:ring-ring/50 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3">
              <IconChevronDown className="text-muted-foreground size-4 -rotate-90 transition-transform group-data-panel-open/trigger:rotate-0" />
              {g.name}
              <span className="ml-auto flex items-center gap-2">
                <StatusDot status={worstOf(g.components)} />
                <span className="text-muted-foreground font-normal">
                  {LABELS[worstOf(g.components)]}
                </span>
              </span>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ComponentList
                components={g.components}
                incidents={status.incidents}
              />
            </CollapsibleContent>
          </Collapsible>
        ) : (
          <ComponentList
            components={g.components}
            incidents={status.incidents}
            key="ungrouped"
          />
        )
      )}
    </div>
    <StatusBarsLegend />
  </section>
);

interface PageEvent {
  affected: string[];
  at: number;
  entries: TimelineEntry[];
  id: string;
  title: string;
  tone: Tone;
}

/** Everything that is not already a notice at the top of the page. */
const eventsOf = (status: Status): PageEvent[] =>
  [
    ...status.incidents
      .filter((i) => i.status === "resolved")
      .map((i) => ({
        affected: i.affected,
        at: i.startedAt,
        entries: incidentEntries(i),
        id: i.id,
        title: i.title,
        tone: incidentMeta(i.status).tone,
      })),
    ...status.windows
      .filter((w) => w.state !== "active")
      .map((w) => ({
        affected: w.affected,
        at: w.startsAt,
        entries: windowEntries(w),
        id: w.id,
        title: w.title,
        tone: "maintenance" as const,
      })),
  ].toSorted((a, b) => b.at - a.at);

const EventRow = ({
  event,
  now,
  total,
}: {
  event: PageEvent;
  now: number;
  total: number;
}) => (
  <li className="grid gap-x-6 gap-y-3 py-8 first:pt-0 last:pb-0 sm:grid-cols-[8rem_minmax(0,1fr)]">
    <div className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-2">
      <span className="font-medium tabular-nums">
        <When dateOnly value={event.at} />
      </span>
      <Badge className={TONE_BADGE[event.at > now ? event.tone : "paused"]}>
        {relativeTime(event.at, now)}
      </Badge>
    </div>
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="text-base font-medium text-balance">{event.title}</h3>
      <Affected names={event.affected} total={total} />
      <EventTimeline entries={event.entries} />
    </div>
  </li>
);

const RecentEvents = ({ status, total }: { status: Status; total: number }) => {
  const [all, setAll] = useState(false);
  const events = eventsOf(status);
  const recent = events.filter(
    (e) => e.at > status.generatedAt - RECENT_DAYS * DAY
  );
  const shown = all ? events : recent;
  const older = events.length - recent.length;
  return (
    <section aria-labelledby="events" className="flex flex-col gap-6">
      <h2 className="font-serif text-xl" id="events">
        Recent events
      </h2>
      {shown.length === 0 ? (
        <EmptyState icon={IconMoodSmile} title="A quiet fortnight">
          Nothing finished or scheduled in the last {RECENT_DAYS} days.
        </EmptyState>
      ) : (
        <ol className="flex flex-col divide-y">
          {shown.map((e) => (
            <EventRow
              event={e}
              key={e.id}
              now={status.generatedAt}
              total={total}
            />
          ))}
        </ol>
      )}
      {older > 0 && !all ? (
        <Button
          className="self-center"
          onClick={() => setAll(true)}
          variant="outline"
        >
          Show {older} older {older === 1 ? "event" : "events"}
        </Button>
      ) : null}
    </section>
  );
};

/** Keeps an open page current without a manual reload. */
const useAutoRefresh = () => {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void router.invalidate();
      }
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);
};

const StatusView = ({ status }: { status: Status }) => {
  useAutoRefresh();
  const { page } = status;
  const total = status.groups.reduce((n, g) => n + g.components.length, 0);
  const active = status.incidents.filter((i) => i.status !== "resolved");
  const running = status.windows.filter((w) => w.state === "active");
  return (
    <div
      style={
        page.accentColor
          ? ({ "--accent-brand": page.accentColor } as CSSProperties)
          : undefined
      }
    >
      {page.accentColor ? (
        <div aria-hidden className="h-1 bg-(--accent-brand)" />
      ) : null}
      <div className="mx-auto flex max-w-4xl flex-col gap-8 px-4 pt-6 pb-10 sm:px-6">
        <header className="flex items-center gap-3">
          {page.logoUrl ? (
            <img alt="" className="h-8 w-auto max-w-40" src={page.logoUrl} />
          ) : (
            <EntityAvatar
              className="size-8"
              kind="workspace"
              name={page.slug}
            />
          )}
          <h1 className="truncate font-serif text-xl tracking-tight">
            {page.title}
          </h1>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <SubscribePopover slug={page.slug} />
            <ThemeToggle />
          </div>
        </header>
        <main className="flex flex-col gap-8">
          {page.description ? (
            <p className="text-muted-foreground -mt-4 text-pretty">
              {page.description}
            </p>
          ) : null}
          <Hero status={status} />
          {active.map((i) => (
            <Notice
              affected={i.affected}
              entries={incidentEntries(i)}
              key={i.id}
              title={i.title}
              tone={incidentMeta(i.status).tone}
              total={total}
            />
          ))}
          {running.map((w) => (
            <Notice
              affected={w.affected}
              entries={windowEntries(w)}
              key={w.id}
              title={w.title}
              tone="maintenance"
              total={total}
            />
          ))}
          <SystemStatus status={status} />
          <RecentEvents status={status} total={total} />
        </main>
        <SiteFooter />
      </div>
    </div>
  );
};

export const PublicStatus = ({
  data,
  slug,
}: {
  data: { locked: true; title: string } | { locked: false; status: Status };
  slug: string;
}) =>
  data.locked ? (
    <Locked slug={slug} title={data.title} />
  ) : (
    <StatusView status={data.status} />
  );
