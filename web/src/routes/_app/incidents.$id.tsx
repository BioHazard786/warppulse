import { IconHandStop, IconSend } from "@tabler/icons-react";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";

import { CopyField } from "@/components/copy-field";
import { EventTimeline } from "@/components/event-timeline";
import { RadioCards } from "@/components/radio-cards";
import {
  IncidentBadge,
  LabeledField,
  PageHeader,
  Section,
  SubmitButton,
} from "@/components/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { When } from "@/components/when";
import { incidentMeta } from "@/lib/format";
import { incidentQuery } from "@/lib/queries";
import { useCan } from "@/lib/use-actor";
import {
  acknowledgeIncidentFn,
  postIncidentUpdateFn,
} from "@/server/functions/incidents";

type Status = "open" | "acknowledged" | "resolved";
const STATUSES = (["open", "acknowledged", "resolved"] as const).map(
  (value) => ({ label: incidentMeta(value).label, value })
);
interface SnapshotData {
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

const SnapshotCard = ({
  location,
  snap,
}: {
  location: string;
  snap: SnapshotData;
}) => (
  <Card>
    <CardHeader>
      <CardTitle>{location}</CardTitle>
    </CardHeader>
    <CardContent>
      <p className="font-mono text-xs tabular-nums">
        load {snap.load1?.toFixed(2)} {snap.load5?.toFixed(2)}{" "}
        {snap.load15?.toFixed(2)} · cpu {snap.cpuPct}% · memory{" "}
        {snap.memUsedPct}% of {snap.memTotalMb} MB · disk {snap.diskPath}{" "}
        {snap.diskUsedPct}%
      </p>
      {snap.logs?.length ? (
        <CopyField
          className="mt-3"
          title={snap.container || "Container logs"}
          value={snap.logs.join("\n")}
        />
      ) : null}
      {snap.errors?.map((e) => (
        <p className="text-muted-foreground mt-2 text-xs" key={e}>
          {e}
        </p>
      ))}
    </CardContent>
  </Card>
);

const IncidentPage = () => {
  const { id } = Route.useParams();
  const { data: inc } = useSuspenseQuery(incidentQuery(id));
  const allowed = useCan();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>(inc.status);
  const [message, setMessage] = useState("");
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["incident", id] }),
      queryClient.invalidateQueries({ queryKey: ["incidents"] }),
    ]);
  const ack = useMutation({
    mutationFn: () => acknowledgeIncidentFn({ data: { id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: refresh,
  });
  const post = useMutation({
    mutationFn: () => postIncidentUpdateFn({ data: { id, message, status } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async () => {
      setMessage("");
      await refresh();
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    post.mutate();
  };
  const canUpdate = allowed({ incident: ["update"] });

  return (
    <>
      <PageHeader
        actions={
          canUpdate && inc.status === "open" ? (
            <Button disabled={ack.isPending} onClick={() => ack.mutate()}>
              {ack.isPending ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <IconHandStop data-icon="inline-start" />
              )}
              Acknowledge
            </Button>
          ) : null
        }
        description={
          <>
            Started <When value={inc.startedAt} />
            {inc.resolvedAt ? (
              <>
                , resolved <When value={inc.resolvedAt} />
              </>
            ) : null}
            {inc.monitorId ? (
              <>
                {" · "}
                <Link
                  className="underline"
                  params={{ id: inc.monitorId }}
                  to="/monitors/$id"
                >
                  view monitor
                </Link>
              </>
            ) : null}
          </>
        }
        title={
          <span className="flex items-center gap-3">
            {inc.title}
            <IncidentBadge status={inc.status} />
          </span>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Section aside={`${inc.updates.length} total`} title="Timeline">
          <EventTimeline
            entries={inc.updates.map((u) => ({
              body: u.message,
              id: u.id,
              meta: (
                <>
                  <When value={u.createdAt} /> ·{" "}
                  {u.source === "auto" ? "Warppulse" : (u.author ?? "someone")}
                </>
              ),
              title: incidentMeta(u.status).label,
              tone: incidentMeta(u.status).tone,
            }))}
          />
        </Section>
        {canUpdate ? (
          <Card>
            <CardHeader>
              <CardTitle>Post an update</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={submit}>
                <FieldGroup>
                  <Field>
                    <FieldLabel>Status</FieldLabel>
                    <RadioCards
                      className="sm:grid-cols-1"
                      label="Status"
                      onChange={setStatus}
                      options={STATUSES}
                      value={status}
                    />
                  </Field>
                  <LabeledField
                    hint="Shown on status pages that include this monitor"
                    htmlFor="message"
                    label="Message"
                  >
                    <Textarea
                      id="message"
                      onChange={(e) => setMessage(e.target.value)}
                      required
                      rows={4}
                      value={message}
                    />
                  </LabeledField>
                  <SubmitButton busy={post.isPending}>
                    <IconSend data-icon="inline-start" />
                    Post update
                  </SubmitButton>
                </FieldGroup>
              </form>
            </CardContent>
          </Card>
        ) : null}
      </div>
      {inc.snapshots.length > 0 ? (
        <Section className="mt-10" title="Snapshots when it opened">
          <div className="grid gap-4 lg:grid-cols-2">
            {inc.snapshots.map((snap) => (
              <SnapshotCard
                key={snap.id}
                location={snap.location}
                snap={snap.data}
              />
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
};

export const Route = createFileRoute("/_app/incidents/$id")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(incidentQuery(params.id)),
  component: IncidentPage,
});
