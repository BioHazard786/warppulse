import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { PageHeader } from "@/components/status";
import { StatusPageForm } from "@/components/status-page-form";
import { toast } from "@/components/ui/toast";
import type { StatusPageInput } from "@/lib/status-page-schema";
import { createStatusPageFn } from "@/server/functions/admin";

const NewStatusPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (input: StatusPageInput) => createStatusPageFn({ data: input }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: ["statusPages"] });
      await navigate({ params: { id }, to: "/status-pages/$id" });
    },
  });
  return (
    <>
      <PageHeader title="New status page" />
      <StatusPageForm
        busy={create.isPending}
        onSubmit={(input) => create.mutate(input)}
      />
    </>
  );
};

export const Route = createFileRoute("/_app/status-pages/new")({
  component: NewStatusPage,
});
