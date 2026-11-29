import {
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";

import { ConfirmAction } from "@/components/confirm-action";
import { CopyField } from "@/components/copy-field";
import { MonitorCharts } from "@/components/monitor-charts";
import {
  PageHeader,
  Section,
  Stat,
  StatGrid,
  StatusDot,
} from "@/components/status";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { formatLatency, relativeTime, statusMeta } from "@/lib/format";
import { monitorTarget } from "@/lib/monitor-schema";
import { monitorQuery } from "@/lib/queries";
import { useCan } from "@/lib/use-actor";
import {
  deleteMonitorFn,
  runMonitorNowFn,
  setMonitorEnabledFn,
} from "@/server/functions/monitors";

const managedNote = (m: { discoveredKey: string | null; managed: boolean }) => {
  if (!m.managed) {
    return "";
  }
  return m.discoveredKey
    ? " · from Docker labels (change the container's warppulse.* labels)"
    : " · managed by warppulse.yaml (edit the file, then warppulse apply)";
};

const MonitorPage = () => {
  const { id } = Route.useParams();
  const { data: m } = useSuspenseQuery(monitorQuery(id));
  const allowed = useCan();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["monitor", id] }),
      queryClient.invalidateQueries({ queryKey: ["monitors"] }),
      queryClient.invalidateQueries({ queryKey: ["series", id] }),
    ]);

  const run = useMutation({
    mutationFn: () => runMonitorNowFn({ data: { id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async (r) => {
      toast.add({
        description: `${r.message} · ${formatLatency(r.latencyMs)}`,
        title: r.ok ? "Up" : "Down",
        type: r.ok ? "success" : "error",
      });
      await refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: () =>
      setMonitorEnabledFn({ data: { enabled: !m.enabled, id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => deleteMonitorFn({ data: { id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: ["monitor", id] });
      await queryClient.invalidateQueries({ queryKey: ["monitors"] });
      toast.add({ title: "Monitor deleted", type: "success" });
      await navigate({ to: "/" });
    },
  });
  const canEdit = allowed({ monitor: ["update"] }) && !m.managed;
  const status = m.enabled ? (m.state?.status ?? "pending") : "paused";

  return (
    <>
      <PageHeader
        actions={
          canEdit ? (
            <>
              <ButtonGroup>
                {m.type === "push" ? null : (
                  <Button
                    disabled={run.isPending || !m.enabled}
                    onClick={() => run.mutate()}
                    variant="outline"
                  >
                    {run.isPending ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <IconRefresh data-icon="inline-start" />
                    )}
                    Check now
                  </Button>
                )}
                <Button
                  disabled={toggle.isPending}
                  onClick={() => toggle.mutate()}
                  variant="outline"
                >
                  {m.enabled ? (
                    <IconPlayerPause data-icon="inline-start" />
                  ) : (
                    <IconPlayerPlay data-icon="inline-start" />
                  )}
                  {m.enabled ? "Pause" : "Resume"}
                </Button>
                <Button
                  nativeButton={false}
                  render={<Link params={{ id }} to="/monitors/$id/edit" />}
                  variant="outline"
                >
                  <IconPencil data-icon="inline-start" />
                  Edit
                </Button>
              </ButtonGroup>
              {allowed({ monitor: ["delete"] }) ? (
                <ConfirmAction
                  confirmLabel="Delete monitor"
                  description="All of its check history goes with it. This cannot be undone."
                  disabled={remove.isPending}
                  onConfirm={() => remove.mutate()}
                  title={`Delete "${m.name}"?`}
                  variant="destructive"
                >
                  <IconTrash data-icon="inline-start" />
                  Delete
                </ConfirmAction>
              ) : null}
            </>
          ) : null
        }
        description={`${m.type.toUpperCase()} · ${monitorTarget(m.type, m.config)} · every ${m.intervalSeconds}s${managedNote(m)}`}
        title={m.name}
      />
      <StatGrid className="mb-10 grid-cols-1 sm:grid-cols-3">
        <Stat
          hint={`since ${relativeTime(m.state?.since)}`}
          label="Current status"
        >
          <span className="flex items-center gap-3">
            <StatusDot className="size-2.5" status={status} />
            {statusMeta(status).label}
          </span>
        </Stat>
        <Stat hint={m.state?.lastMessage ?? "No result yet"} label="Last check">
          {relativeTime(m.state?.lastCheckedAt)}
        </Stat>
        <Stat hint={`${m.retries} retries before alerting`} label="Latency">
          {formatLatency(m.state?.lastLatencyMs)}
        </Stat>
      </StatGrid>
      {m.pushUrl ? (
        <Section className="mb-10" title="Heartbeat URL">
          <CopyField value={m.pushUrl} />
          <p className="text-muted-foreground text-sm">
            Call it from your job (GET or POST). Add{" "}
            <code className="font-mono">?status=down&amp;msg=…</code> to report
            a failure explicitly.
          </p>
          <CopyField prompt value={`curl -fsS "${m.pushUrl}" > /dev/null`} />
        </Section>
      ) : null}
      <MonitorCharts monitorId={id} />
    </>
  );
};

export const Route = createFileRoute("/_app/monitors/$id/")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(monitorQuery(params.id)),
  component: MonitorPage,
});
