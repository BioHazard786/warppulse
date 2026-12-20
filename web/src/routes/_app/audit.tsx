import {
  IconChevronRight,
  IconMoodEmpty,
  IconUserOff,
} from "@tabler/icons-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useHydrated } from "@tanstack/react-router";
import { cn } from "cn";
import { Fragment } from "react";
import type { ReactNode } from "react";

import { EntityAvatar } from "@/components/entity-avatar";
import { EmptyState, PageHeader, Section } from "@/components/status";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { When } from "@/components/when";
import { byDay } from "@/lib/days";
import { auditQuery } from "@/lib/queries";
import type { listAuditFn } from "@/server/functions/admin";

type Entry = Awaited<ReturnType<typeof listAuditFn>>[number];

const display = (value: unknown) => {
  if (Array.isArray(value)) {
    return value.map(String).join(", ") || "none";
  }
  return typeof value === "string" ? value : JSON.stringify(value);
};

const AuditDetails = ({ meta }: { meta: Record<string, unknown> }) => (
  <dl className="grid w-fit grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-xs">
    {Object.entries(meta).map(([key, value]) => (
      <Fragment key={key}>
        <dt className="text-muted-foreground">{key}</dt>
        <dd className="font-mono break-all">{display(value)}</dd>
      </Fragment>
    ))}
  </dl>
);

/** What the entry is about, when it recorded a name. */
const targetOf = ({ meta }: Entry) => {
  const name = meta?.name ?? meta?.title ?? meta?.slug;
  return typeof name === "string" ? name : null;
};

const RowBody = ({
  entry: r,
  expandable,
}: {
  entry: Entry;
  expandable: boolean;
}) => (
  <>
    {r.actor ? (
      <EntityAvatar className="size-6" image={r.actorImage} name={r.actor} />
    ) : (
      <Avatar className="size-6">
        <AvatarFallback>
          <IconUserOff aria-hidden className="size-3.5" />
        </AvatarFallback>
      </Avatar>
    )}
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 leading-6">
      <span className="text-sm font-medium">{r.actor ?? "deleted user"}</span>
      <code className="bg-muted rounded-md px-1.5 py-0.5 font-mono text-xs">
        {r.action}
      </code>
      <span className="text-muted-foreground min-w-0 truncate text-sm">
        {targetOf(r)}
      </span>
    </span>
    <span className="flex shrink-0 items-center gap-3 text-xs leading-6">
      <span className="text-muted-foreground font-mono tabular-nums">
        <When timeOnly value={r.createdAt} />
      </span>
      <IconChevronRight
        aria-hidden
        className={cn(
          "text-muted-foreground size-3.5 transition-transform group-aria-expanded/row:rotate-90",
          !expandable && "invisible"
        )}
      />
    </span>
  </>
);

/** One change; its recorded details open below it. */
const Row = ({ entry }: { entry: Entry }) => (
  <li className="border-b">
    {entry.meta && Object.keys(entry.meta).length > 0 ? (
      <Collapsible>
        <CollapsibleTrigger variant="row">
          <RowBody entry={entry} expandable />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="mb-3 ml-13 pr-4">
            <AuditDetails meta={entry.meta} />
          </div>
        </CollapsibleContent>
      </Collapsible>
    ) : (
      <div className="flex w-full items-center gap-3 px-4 py-3">
        <RowBody entry={entry} expandable={false} />
      </div>
    )}
  </li>
);

const Day = ({ children, first }: { children: ReactNode; first: Entry }) => (
  <section>
    <h2 className="bg-muted/40 text-muted-foreground border-b px-4 py-2 text-xs">
      <When dateOnly value={first.createdAt} />
    </h2>
    <ol>{children}</ol>
  </section>
);

const AuditPage = () => {
  const { data } = useSuspenseQuery(auditQuery);
  const hydrated = useHydrated();
  const days = byDay(data, (r) => new Date(r.createdAt), hydrated);
  return (
    <>
      <PageHeader
        description="The last 200 changes in this workspace."
        title="Audit log"
      />
      {data.length === 0 ? (
        <EmptyState icon={IconMoodEmpty} title="Nothing recorded yet" />
      ) : (
        <Section aside={`${data.length} total`} title="Activity">
          <div className="overflow-hidden rounded-xl border [&>section:last-child_li:last-child]:border-b-0">
            {days.map((entries) => (
              <Day first={entries[0] as Entry} key={entries[0]?.id}>
                {entries.map((r) => (
                  <Row entry={r} key={r.id} />
                ))}
              </Day>
            ))}
          </div>
        </Section>
      )}
    </>
  );
};

export const Route = createFileRoute("/_app/audit")({
  loader: ({ context }) => context.queryClient.ensureQueryData(auditQuery),
  head: () => ({ meta: [{ title: "Audit log · Warppulse" }] }),
  component: AuditPage,
});
