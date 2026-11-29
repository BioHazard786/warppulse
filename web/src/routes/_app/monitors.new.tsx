import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { MonitorForm } from "@/components/monitor-form";
import { PageHeader } from "@/components/status";
import { toast } from "@/components/ui/toast";
import { emptyForm } from "@/lib/monitor-form";
import type { MonitorInput } from "@/lib/monitor-schema";
import { createMonitorFn } from "@/server/functions/monitors";

const NewMonitorPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (input: MonitorInput) => createMonitorFn({ data: input }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: ["monitors"] });
      toast.add({
        title: "Monitor created. The first check runs within one interval.",
        type: "success",
      });
      await navigate({ params: { id }, to: "/monitors/$id" });
    },
  });
  return (
    <>
      <PageHeader title="New monitor" />
      <MonitorForm
        busy={create.isPending}
        initial={emptyForm()}
        onSubmit={(input) => create.mutate(input)}
        submitLabel="Create monitor"
      />
    </>
  );
};

export const Route = createFileRoute("/_app/monitors/new")({
  head: () => ({ meta: [{ title: "New monitor · Warppulse" }] }),
  component: NewMonitorPage,
});
