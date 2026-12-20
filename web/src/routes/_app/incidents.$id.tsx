import { IconHandStop, IconSend } from "@tabler/icons-react";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { cn } from "cn";
import { useState } from "react";
import type { FormEvent } from "react";

import { CopyField } from "@/components/copy-field";
import { EventTimeline } from "@/components/event-timeline";
import { HostUsage } from "@/components/host-usage";
import { RadioCards } from "@/components/radio-cards";
import {
  IncidentBadge,
  LabeledField,
  PageHeader,
  Section,
  StatusBadge,
  SubmitButton,
} from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { When } from "@/components/when";
import { incidentMeta } from "@/lib/format";
import { incidentQuery } from "@/lib/queries";
import { usageAlert, usageOf } from "@/lib/usage";
import type { HostSnapshot } from "@/lib/usage";
import { useCan } from "@/lib/use-actor";
import {
  acknowledgeIncidentFn,
  postIncidentUpdateFn,
} from "@/server/functions/incidents";

type Status = "open" | "acknowledged" | "resolved";
const STATUSES = (["open", "acknowledged", "resolved"] as const).map(
  (value) => ({ label: incidentMeta(value).label, value })
);

const SnapshotCard = ({
  location,
  snap,
}: {
  location: string;
  snap: HostSnapshot;
}) => {
  const alert = usageAlert(usageOf(snap));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{location}</CardTitle>
        {alert ? (
          <CardAction>
            <StatusBadge {...alert} />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <HostUsage snap={snap} />
        {snap.logs?.length ? (
          <CopyField
            title={snap.container || "Container logs"}
            value={snap.logs.join("\n")}
          />
        ) : null}
      </CardContent>
    </Card>
  );
};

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
          <div
            className={cn(
              "grid gap-4",
              inc.snapshots.length > 1 && "lg:grid-cols-2"
            )}
          >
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
