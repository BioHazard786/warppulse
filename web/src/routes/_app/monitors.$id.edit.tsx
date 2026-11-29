import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { MonitorForm } from "@/components/monitor-form";
import { PageHeader } from "@/components/status";
import { toast } from "@/components/ui/toast";
import { formFromMonitor } from "@/lib/monitor-form";
import type { MonitorInput } from "@/lib/monitor-schema";
import { monitorQuery } from "@/lib/queries";
import { updateMonitorFn } from "@/server/functions/monitors";

const EditMonitorPage = () => {
  const { id } = Route.useParams();
  const { data: monitor } = useSuspenseQuery(monitorQuery(id));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (input: MonitorInput) =>
      updateMonitorFn({ data: { id, monitor: input } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["monitors"] }),
        queryClient.invalidateQueries({ queryKey: ["monitor", id] }),
      ]);
      toast.add({ title: "Saved", type: "success" });
      await navigate({ params: { id }, to: "/monitors/$id" });
    },
  });
  return (
    <>
      <PageHeader title={`Edit ${monitor.name}`} />
      <MonitorForm
        busy={save.isPending}
        hasSecret={monitor.hasSecret}
        initial={formFromMonitor(monitor)}
        onSubmit={(input) => save.mutate(input)}
        submitLabel="Save changes"
      />
    </>
  );
};

export const Route = createFileRoute("/_app/monitors/$id/edit")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(monitorQuery(params.id)),
  component: EditMonitorPage,
});
