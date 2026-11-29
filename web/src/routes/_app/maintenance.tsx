import {
  IconCalendar,
  IconCalendarCheck,
  IconCalendarPlus,
  IconMoodSmile,
  IconTool,
} from "@tabler/icons-react";
import { revalidateLogic } from "@tanstack/react-form";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { ConfirmAction } from "@/components/confirm-action";
import { focusFirstError, useAppForm } from "@/components/form";
import {
  EmptyState,
  PageHeader,
  Section,
  StatusBadge,
  StatusDot,
  SubmitButton,
} from "@/components/status";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup } from "@/components/ui/field";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { toast } from "@/components/ui/toast";
import { When } from "@/components/when";
import {
  emptyMaintenance,
  maintenanceErrors,
  toMaintenanceInput,
} from "@/lib/maintenance-form";
import { maintenanceQuery, monitorsQuery } from "@/lib/queries";
import { useCan } from "@/lib/use-actor";
import {
  createMaintenanceFn,
  deleteMaintenanceFn,
} from "@/server/functions/admin";

const REPEATS = [
  { label: "Once", value: "none" },
  { label: "Every day", value: "daily" },
  { label: "Every week", value: "weekly" },
] as const;
const NewWindow = () => {
  const queryClient = useQueryClient();
  const monitors = useQuery(monitorsQuery);
  const create = useMutation({
    mutationFn: (data: Parameters<typeof createMaintenanceFn>[0]["data"]) =>
      createMaintenanceFn({ data }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["maintenance"] });
      form.reset();
      toast.add({ title: "Maintenance window scheduled", type: "success" });
    },
  });
  const form = useAppForm({
    canSubmitWhenInvalid: true,
    defaultValues: emptyMaintenance(),
    onSubmit: ({ value }) => create.mutate(toMaintenanceInput(value)),
    onSubmitInvalid: focusFirstError,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: ({ value }) => maintenanceErrors(value) },
  });
  return (
    <Card className="mb-10">
      <CardHeader>
        <CardTitle>Schedule maintenance</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <FieldGroup>
            <form.AppField name="title">
              {(field) => (
                <field.TextField
                  icon={<IconTool />}
                  label="Title"
                  placeholder="Database upgrade"
                />
              )}
            </form.AppField>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <form.AppField name="startsAt">
                {(field) => (
                  <field.TextField
                    icon={<IconCalendar />}
                    label="Starts"
                    type="datetime-local"
                  />
                )}
              </form.AppField>
              <form.AppField name="endsAt">
                {(field) => (
                  <field.TextField
                    icon={<IconCalendarCheck />}
                    label="Ends"
                    type="datetime-local"
                  />
                )}
              </form.AppField>
            </div>
            <form.AppField name="repeat">
              {(field) => <field.RadioField label="Repeat" options={REPEATS} />}
            </form.AppField>
            <form.AppField name="monitorIds">
              {(field) => (
                <field.ChipsField
                  description={
                    field.state.value.length
                      ? `${field.state.value.length} selected`
                      : "None selected means every monitor in the workspace."
                  }
                  items={(monitors.data ?? []).map((m) => ({
                    icon: <StatusDot status={m.status} />,
                    id: m.id,
                    label: m.name,
                  }))}
                  legend="Monitors"
                />
              )}
            </form.AppField>
            <form.AppForm>
              <form.FormErrors />
            </form.AppForm>
            <Field orientation="horizontal">
              <SubmitButton busy={create.isPending}>
                <IconCalendarPlus data-icon="inline-start" />
                Schedule window
              </SubmitButton>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
};

const MaintenancePage = () => {
  const { data } = useSuspenseQuery(maintenanceQuery);
  const allowed = useCan();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) => deleteMaintenanceFn({ data: { id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["maintenance"] }),
  });
  return (
    <>
      <PageHeader
        description="Checks keep running during a window, but no incidents or alerts fire, and status pages show a banner."
        title="Maintenance"
      />
      {allowed({ maintenance: ["create"] }) ? <NewWindow /> : null}
      {data.length === 0 ? (
        <EmptyState icon={IconMoodSmile} title="No maintenance scheduled">
          Everything alerts normally. Schedule a window before planned work.
        </EmptyState>
      ) : (
        <Section aside={`${data.length} total`} title="Windows">
          <ItemGroup className="gap-2">
            {data.map((w) => (
              <Item key={w.id} variant="outline">
                <ItemMedia variant="icon">
                  <IconTool className="text-maintenance" />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>
                    {w.title}
                    {w.active ? <StatusBadge status="maintenance" /> : null}
                  </ItemTitle>
                  <ItemDescription>
                    <When value={w.startsAt} /> → <When value={w.endsAt} />
                    {w.repeat === "none" ? "" : ` · repeats ${w.repeat}`}
                    {w.monitorIds.length
                      ? ` · ${w.monitorIds.length} ${w.monitorIds.length === 1 ? "monitor" : "monitors"}`
                      : " · all monitors"}
                  </ItemDescription>
                </ItemContent>
                {allowed({ maintenance: ["delete"] }) ? (
                  <ItemActions>
                    <ConfirmAction
                      confirmLabel="Remove"
                      description="Alerts resume normally for the monitors it covered."
                      onConfirm={() => remove.mutate(w.id)}
                      size="sm"
                      title={`Remove "${w.title}"?`}
                    >
                      Remove
                    </ConfirmAction>
                  </ItemActions>
                ) : null}
              </Item>
            ))}
          </ItemGroup>
        </Section>
      )}
    </>
  );
};

export const Route = createFileRoute("/_app/maintenance")({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(maintenanceQuery),
  head: () => ({ meta: [{ title: "Maintenance · Warppulse" }] }),
  component: MaintenancePage,
});
