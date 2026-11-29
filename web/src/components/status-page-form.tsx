import {
  IconArrowDown,
  IconArrowUp,
  IconMoodEmpty,
  IconPalette,
  IconPhoto,
  IconPlus,
  IconWorld,
  IconX,
} from "@tabler/icons-react";
import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { focusFirstError, useAppForm } from "@/components/form";
import { SimpleSelect } from "@/components/simple-select";
import { EmptyState, SubmitButton } from "@/components/status";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroupText } from "@/components/ui/input-group";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { monitorsQuery } from "@/lib/queries";
import {
  emptyStatusPage,
  formFromStatusPage,
  statusPageErrors,
  toStatusPageInput,
} from "@/lib/status-page-form";
import type { StatusPageInitial } from "@/lib/status-page-form";
import type { StatusPageInput } from "@/lib/status-page-schema";

export const StatusPageForm = ({
  busy,
  initial,
  onSubmit,
}: {
  busy: boolean;
  initial?: StatusPageInitial;
  onSubmit: (input: StatusPageInput) => void;
}) => {
  const monitors = useQuery(monitorsQuery);
  const form = useAppForm({
    canSubmitWhenInvalid: true,
    defaultValues: initial ? formFromStatusPage(initial) : emptyStatusPage(),
    onSubmit: ({ value }) => onSubmit(toStatusPageInput(value)),
    onSubmitInvalid: focusFirstError,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: ({ value }) => statusPageErrors(value) },
  });
  const components = useStore(form.store, (st) => st.values.components);
  const passcodeMode = useStore(form.store, (st) => st.values.passcodeMode);
  const [adding, setAdding] = useState("");
  const nameOf = new Map(monitors.data?.map((m) => [m.id, m.name]));
  const available = (monitors.data ?? []).filter(
    (m) => !components.some((c) => c.monitorId === m.id)
  );

  const passcodeOptions = [
    ...(initial?.hasPasscode
      ? [{ label: "Keep current", value: "keep" as const }]
      : []),
    {
      label: initial?.hasPasscode ? "Change" : "Require passcode",
      value: "set" as const,
    },
    { label: "Public", value: "remove" as const },
  ];

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldGroup>
        <Card>
          <CardHeader>
            <CardTitle>Page</CardTitle>
            <CardDescription>
              What visitors see at the top of the page.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <form.AppField name="title">
                  {(field) => (
                    <field.TextField label="Title" placeholder="Acme status" />
                  )}
                </form.AppField>
                <form.AppField name="slug">
                  {(field) => (
                    <field.TextField
                      className="font-mono"
                      icon={
                        <InputGroupText className="font-mono">
                          /status/
                        </InputGroupText>
                      }
                      label="Slug"
                      placeholder="acme"
                    />
                  )}
                </form.AppField>
              </div>
              <form.AppField name="description">
                {(field) => (
                  <field.TextareaField
                    label="Description"
                    placeholder="Live status of Acme's API and dashboard."
                    rows={2}
                  />
                )}
              </form.AppField>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <form.AppField name="logoUrl">
                  {(field) => (
                    <field.TextField
                      icon={<IconPhoto />}
                      label="Logo URL"
                      placeholder="https://…/logo.svg"
                      type="url"
                    />
                  )}
                </form.AppField>
                <form.AppField name="accentColor">
                  {(field) => (
                    <field.TextField
                      className="font-mono"
                      icon={<IconPalette />}
                      label="Accent colour"
                      placeholder="#2563eb"
                    />
                  )}
                </form.AppField>
              </div>
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Access</CardTitle>
            <CardDescription>
              Where the page lives and who can open it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <form.AppField name="domain">
                {(field) => (
                  <field.TextField
                    className="font-mono"
                    hint="Point a CNAME at this server; HTTPS is issued automatically."
                    icon={<IconWorld />}
                    label="Custom domain"
                    placeholder="status.client.com"
                  />
                )}
              </form.AppField>
              <form.AppField name="passcodeMode">
                {(field) => (
                  <field.RadioField
                    label="Passcode protection"
                    options={passcodeOptions}
                  />
                )}
              </form.AppField>
              {passcodeMode === "set" ? (
                <form.AppField name="passcode">
                  {(field) => (
                    <field.SecretField
                      autoComplete="new-password"
                      label="New passcode"
                    />
                  )}
                </form.AppField>
              ) : null}
            </FieldGroup>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Components</CardTitle>
            <CardDescription>
              Monitors shown on the page, top to bottom. Give them a public name
              and group them if you like.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              {components.length === 0 ? (
                <EmptyState icon={IconMoodEmpty} title="No components yet">
                  Add a monitor below to show it on this page.
                </EmptyState>
              ) : (
                <ItemGroup className="gap-2">
                  {components.map((c, i) => (
                    <Item key={c.monitorId} variant="outline" size="sm">
                      <ItemMedia>
                        <span className="text-muted-foreground font-mono text-xs tabular-nums">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                      </ItemMedia>
                      <ItemContent className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
                        <ItemTitle className="truncate">
                          {nameOf.get(c.monitorId) ?? c.monitorId}
                        </ItemTitle>
                        <form.AppField name={`components[${i}].displayName`}>
                          {(field) => (
                            <field.CompactField
                              label="Public name"
                              placeholder="Public name"
                            />
                          )}
                        </form.AppField>
                        <form.AppField name={`components[${i}].groupName`}>
                          {(field) => (
                            <field.CompactField
                              label="Group"
                              placeholder="Group"
                            />
                          )}
                        </form.AppField>
                      </ItemContent>
                      <ItemActions>
                        <ButtonGroup>
                          <Button
                            aria-label="Move up"
                            disabled={i === 0}
                            onClick={() =>
                              form.moveFieldValues("components", i, i - 1)
                            }
                            size="icon-sm"
                            type="button"
                            variant="outline"
                          >
                            <IconArrowUp />
                          </Button>
                          <Button
                            aria-label="Move down"
                            disabled={i === components.length - 1}
                            onClick={() =>
                              form.moveFieldValues("components", i, i + 1)
                            }
                            size="icon-sm"
                            type="button"
                            variant="outline"
                          >
                            <IconArrowDown />
                          </Button>
                          <Button
                            aria-label="Remove"
                            onClick={() =>
                              form.removeFieldValue("components", i)
                            }
                            size="icon-sm"
                            type="button"
                            variant="outline"
                          >
                            <IconX />
                          </Button>
                        </ButtonGroup>
                      </ItemActions>
                    </Item>
                  ))}
                </ItemGroup>
              )}
              {available.length > 0 ? (
                <Field>
                  <FieldLabel htmlFor="sp-add">Add a monitor</FieldLabel>
                  <ButtonGroup className="w-full max-w-md">
                    <SimpleSelect
                      id="sp-add"
                      onChange={setAdding}
                      options={[
                        { label: "Pick a monitor…", value: "" },
                        ...available.map((m) => ({
                          label: m.name,
                          value: m.id,
                        })),
                      ]}
                      value={adding}
                    />
                    <Button
                      disabled={!adding}
                      onClick={() => {
                        form.pushFieldValue("components", {
                          displayName: "",
                          groupName: "",
                          monitorId: adding,
                        });
                        setAdding("");
                      }}
                      type="button"
                      variant="outline"
                    >
                      <IconPlus data-icon="inline-start" />
                      Add
                    </Button>
                  </ButtonGroup>
                </Field>
              ) : null}
            </FieldGroup>
          </CardContent>
        </Card>
        <form.AppForm>
          <form.FormErrors />
        </form.AppForm>
        <Field orientation="horizontal">
          <SubmitButton busy={busy}>Save status page</SubmitButton>
        </Field>
      </FieldGroup>
    </form>
  );
};
