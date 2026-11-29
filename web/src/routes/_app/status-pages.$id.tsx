import {
  IconExternalLink,
  IconSpeakerphone,
  IconTrash,
} from "@tabler/icons-react";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";

import { ConfirmAction } from "@/components/confirm-action";
import { LabeledField, PageHeader, SubmitButton } from "@/components/status";
import { StatusPageForm } from "@/components/status-page-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { statusPageQuery } from "@/lib/queries";
import type { StatusPageInput } from "@/lib/status-page-schema";
import { useCan } from "@/lib/use-actor";
import {
  deleteStatusPageFn,
  updateStatusPageFn,
} from "@/server/functions/admin";
import { createManualIncidentFn } from "@/server/functions/incidents";

const EditStatusPage = () => {
  const { id } = Route.useParams();
  const { data: page } = useSuspenseQuery(statusPageQuery(id));
  const allowed = useCan();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // Bumped after each save so the form remounts from fresh data (e.g. passcode back to "keep").
  const [saves, setSaves] = useState(0);
  const save = useMutation({
    mutationFn: (input: StatusPageInput) =>
      updateStatusPageFn({ data: { id, page: input } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["statusPage", id] });
      await queryClient.invalidateQueries({ queryKey: ["statusPages"] });
      setSaves((n) => n + 1);
      toast.add({ title: "Saved", type: "success" });
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteStatusPageFn({ data: { id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["statusPages"] });
      await navigate({ to: "/status-pages" });
    },
  });
  const announce = useMutation({
    mutationFn: (data: { message: string; title: string }) =>
      createManualIncidentFn({ data: { ...data, statusPageId: id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async (incidentId) => {
      await queryClient.invalidateQueries({ queryKey: ["incidents"] });
      await navigate({ params: { id: incidentId }, to: "/incidents/$id" });
    },
  });
  const submitIncident = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    announce.mutate({
      message: String(form.get("message")),
      title: String(form.get("title")),
    });
  };

  return (
    <>
      <PageHeader
        actions={
          <>
            <Button
              nativeButton={false}
              render={
                <a
                  href={`/status/${page.slug}`}
                  rel="noopener noreferrer"
                  target="_blank"
                />
              }
              variant="outline"
            >
              <IconExternalLink data-icon="inline-start" />
              View page
            </Button>
            {allowed({ statusPage: ["delete"] }) ? (
              <ConfirmAction
                confirmLabel="Delete page"
                description="The public URL stops working and subscribers are dropped."
                disabled={remove.isPending}
                onConfirm={() => remove.mutate()}
                title={`Delete "${page.title}"?`}
                variant="destructive"
              >
                <IconTrash data-icon="inline-start" />
                Delete
              </ConfirmAction>
            ) : null}
          </>
        }
        description={`${page.domain ?? `/status/${page.slug}`} · ${page.subscribers.confirmed} subscribers${page.subscribers.pending ? `, ${page.subscribers.pending} awaiting confirmation` : ""}`}
        title={page.title}
      />
      {allowed({ statusPage: ["update"] }) ? (
        <StatusPageForm
          busy={save.isPending}
          initial={page}
          key={`${page.id}:${saves}`}
          onSubmit={(input) => save.mutate(input)}
        />
      ) : null}
      {allowed({ incident: ["update"] }) ? (
        <Card className="mt-10">
          <CardHeader>
            <CardTitle>Post an incident</CardTitle>
            <CardDescription>
              For problems no monitor caught. It shows on this page until you
              resolve it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitIncident}>
              <FieldGroup>
                <LabeledField htmlFor="mi-title" label="Title">
                  <Input
                    id="mi-title"
                    name="title"
                    placeholder="Degraded email delivery"
                    required
                  />
                </LabeledField>
                <LabeledField htmlFor="mi-message" label="First update">
                  <Textarea id="mi-message" name="message" required rows={3} />
                </LabeledField>
                <Field orientation="horizontal">
                  <SubmitButton busy={announce.isPending}>
                    <IconSpeakerphone data-icon="inline-start" />
                    Post incident
                  </SubmitButton>
                </Field>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
};

export const Route = createFileRoute("/_app/status-pages/$id")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(statusPageQuery(params.id)),
  component: EditStatusPage,
});
