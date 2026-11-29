import {
  IconLink,
  IconMail,
  IconMoodEmpty,
  IconMoodSad,
  IconPencil,
  IconPlus,
  IconSend,
  IconTag,
  IconTrash,
  IconWebhook,
} from "@tabler/icons-react";
import { revalidateLogic, useStore } from "@tanstack/react-form";
import {
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { ComponentType } from "react";

import {
  DiscordIcon,
  NtfyIcon,
  SlackIcon,
  TelegramIcon,
} from "@/components/brand-icons";
import { ConfirmAction } from "@/components/confirm-action";
import { focusFirstError, useAppForm } from "@/components/form";
import {
  EmptyState,
  PageHeader,
  Section,
  SubmitButton,
} from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { CHANNEL_TYPES } from "@/db/schema";
import type { ChannelType } from "@/db/schema";
import {
  CHANNEL_FIELDS,
  channelErrors,
  emptyChannel,
  formFromChannel,
  toChannelInput,
} from "@/lib/channel-form";
import type { ChannelInput } from "@/lib/channel-schema";
import { relativeTime } from "@/lib/format";
import { channelsQuery, deliveriesQuery } from "@/lib/queries";
import { useCan } from "@/lib/use-actor";
import type { listChannelsFn } from "@/server/functions/channels";
import {
  createChannelFn,
  deleteChannelFn,
  testChannelFn,
  updateChannelFn,
} from "@/server/functions/channels";

type Channel = Awaited<ReturnType<typeof listChannelsFn>>[number];

const LABELS: Record<ChannelType, string> = {
  discord: "Discord",
  email: "Email",
  ntfy: "ntfy",
  slack: "Slack",
  telegram: "Telegram",
  webhook: "Webhook",
};
const ICONS: Record<ChannelType, ComponentType<{ className?: string }>> = {
  discord: DiscordIcon,
  email: IconMail,
  ntfy: NtfyIcon,
  slack: SlackIcon,
  telegram: TelegramIcon,
  webhook: IconWebhook,
};

// Brand marks carry their own colour.
const TINTS: Partial<Record<ChannelType, string>> = {
  email: "text-chart-2",
  webhook: "text-chart-1",
};

const ChannelDialog = ({
  channel,
  onClose,
}: {
  channel: Channel | null;
  onClose: () => void;
}) => {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: async (input: ChannelInput) => {
      if (channel) {
        await updateChannelFn({ data: { channel: input, id: channel.id } });
        return;
      }
      await createChannelFn({ data: input });
    },
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["channels"] });
      toast.add({ title: "Channel saved", type: "success" });
      onClose();
    },
  });

  // A secret is only reusable while the channel keeps its type.
  const keepsSecret = (type: ChannelType) =>
    Boolean(channel?.hasSecret) && channel?.type === type;
  const form = useAppForm({
    canSubmitWhenInvalid: true,
    defaultValues: channel ? formFromChannel(channel) : emptyChannel(),
    onSubmit: ({ value }) =>
      save.mutate(toChannelInput(value, keepsSecret(value.type))),
    onSubmitInvalid: focusFirstError,
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: ({ value }) => channelErrors(value, keepsSecret(value.type)),
    },
  });
  const type = useStore(form.store, (st) => st.values.type);

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {channel ? `Edit ${channel.name}` : "New notification channel"}
          </DialogTitle>
          <DialogDescription>
            Secrets are encrypted at rest and never sent back to the browser.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void form.handleSubmit();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel>Type</FieldLabel>
              <ToggleGroup
                aria-label="Type"
                className="grid w-full grid-cols-2 sm:grid-cols-3"
                onValueChange={(v) =>
                  v[0] && form.setFieldValue("type", v[0] as ChannelType)
                }
                spacing={1}
                value={[type]}
                variant="outline"
              >
                {CHANNEL_TYPES.map((t) => {
                  const TypeIcon = ICONS[t];
                  return (
                    <ToggleGroupItem key={t} value={t}>
                      <TypeIcon className={TINTS[t]} />
                      {LABELS[t]}
                    </ToggleGroupItem>
                  );
                })}
              </ToggleGroup>
            </Field>
            <form.AppField name="name">
              {(field) => (
                <field.TextField
                  label="Name"
                  placeholder={`${LABELS[type]} · on-call`}
                />
              )}
            </form.AppField>
            {CHANNEL_FIELDS[type].map((f) => (
              <form.AppField key={f.key} name={f.key}>
                {(field) => {
                  const hint =
                    f.secret && keepsSecret(type)
                      ? "Stored encrypted. Leave blank to keep the current value."
                      : f.hint;
                  return f.secret && !f.url ? (
                    <field.SecretField hint={hint} label={f.label} />
                  ) : (
                    <field.TextField
                      className={f.url ? "font-mono" : undefined}
                      hint={hint}
                      icon={f.url ? <IconLink /> : undefined}
                      label={f.label}
                      type={f.url ? "url" : "text"}
                    />
                  );
                }}
              </form.AppField>
            ))}
            <form.AppField name="tagsText">
              {(field) => (
                <field.TextField
                  hint="Monitors with any of these tags alert here. Use * for every monitor."
                  icon={<IconTag />}
                  label="Route by tags"
                  placeholder="prod, *"
                />
              )}
            </form.AppField>
            <div className="max-w-40">
              <form.AppField name="escalateAfterMinutes">
                {(field) => (
                  <field.NumberField label="Escalate after" unit="min" />
                )}
              </form.AppField>
            </div>
            <FieldDescription>
              0 alerts at once. Otherwise it only alerts if an incident is still
              unacknowledged after this long.
            </FieldDescription>
            <form.AppForm>
              <form.FormErrors />
            </form.AppForm>
            <DialogFooter>
              <Button onClick={onClose} type="button" variant="outline">
                Cancel
              </Button>
              <SubmitButton busy={save.isPending}>Save channel</SubmitButton>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const deliveryStatus = (d: {
  lastError: string | null;
  result: string | null;
}) => {
  if (d.lastError) {
    return "error" as const;
  }
  return d.result ? undefined : ("running" as const);
};

/** Recent deliveries of a test notification, as an activity trace. */
const Deliveries = ({ id }: { id: string }) => {
  const { data } = useQuery({ ...deliveriesQuery(id), refetchInterval: 3000 });
  if (!data?.length) {
    return null;
  }
  return (
    <Trace className="px-4 pb-4">
      {data.map((d) => (
        <TraceLine key={d.id} status={deliveryStatus(d)}>
          <TraceIcon>{d.lastError ? <IconMoodSad /> : <IconSend />}</TraceIcon>
          <TraceTitle>
            {d.result ?? `Delivering (attempt ${d.attempts})`}
          </TraceTitle>
          <TraceDescription>
            {relativeTime(d.createdAt)}
            {d.lastError ? ` · ${d.lastError}` : ""}
          </TraceDescription>
        </TraceLine>
      ))}
    </Trace>
  );
};

const ChannelsPage = () => {
  const { data } = useSuspenseQuery(channelsQuery);
  const allowed = useCan();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Channel | null | "new">(null);
  const [tested, setTested] = useState<string[]>([]);
  const test = useMutation({
    mutationFn: (id: string) => testChannelFn({ data: { id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: (_r, id) => {
      setTested((t) => [...t, id]);
      toast.add({
        title: "Test queued; delivery status appears below the channel.",
        type: "success",
      });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteChannelFn({ data: { id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["channels"] }),
  });
  const canEdit = allowed({ channel: ["update"] });

  return (
    <>
      <PageHeader
        actions={
          allowed({ channel: ["create"] }) ? (
            <Button onClick={() => setEditing("new")}>
              <IconPlus data-icon="inline-start" />
              New channel
            </Button>
          ) : null
        }
        description="Where alerts go. Link channels to monitors, or route them by tag."
        title="Notification channels"
      />
      {data.length === 0 ? (
        <EmptyState
          action={
            allowed({ channel: ["create"] }) ? (
              <Button onClick={() => setEditing("new")}>
                <IconPlus data-icon="inline-start" />
                New channel
              </Button>
            ) : null
          }
          icon={IconMoodEmpty}
          title="No channels yet"
        >
          Add Telegram, Discord, Slack, email, ntfy or a signed webhook.
        </EmptyState>
      ) : (
        <Section aside={`${data.length} total`} title="Channels">
          <ItemGroup className="gap-2">
            {data.map((c) => {
              const TypeIcon = ICONS[c.type];
              return (
                <div className="flex flex-col gap-2" key={c.id}>
                  <Item variant="outline">
                    <ItemMedia variant="icon">
                      <TypeIcon className={TINTS[c.type]} />
                    </ItemMedia>
                    <ItemContent>
                      <ItemTitle>
                        {c.name}
                        {c.escalateAfterMinutes > 0 ? (
                          <Badge variant="secondary">
                            escalates after {c.escalateAfterMinutes} min
                          </Badge>
                        ) : null}
                      </ItemTitle>
                      <ItemDescription>
                        {LABELS[c.type]}
                        {c.tags.length ? (
                          <>
                            {" · "}
                            <span className="font-mono">
                              {c.tags.join(", ")}
                            </span>
                          </>
                        ) : null}
                      </ItemDescription>
                    </ItemContent>
                    {canEdit ? (
                      <ItemActions>
                        <ButtonGroup>
                          <Button
                            disabled={test.isPending}
                            onClick={() => test.mutate(c.id)}
                            size="sm"
                            variant="outline"
                          >
                            <IconSend data-icon="inline-start" />
                            Test
                          </Button>
                          <Button
                            onClick={() => setEditing(c)}
                            size="sm"
                            variant="outline"
                          >
                            <IconPencil data-icon="inline-start" />
                            Edit
                          </Button>
                        </ButtonGroup>
                        <ConfirmAction
                          confirmLabel="Delete"
                          description="Monitors linked to it stop alerting here."
                          onConfirm={() => remove.mutate(c.id)}
                          size="sm"
                          title={`Delete "${c.name}"?`}
                          variant="ghost"
                        >
                          <IconTrash />
                          <span className="sr-only">Delete {c.name}</span>
                        </ConfirmAction>
                      </ItemActions>
                    ) : null}
                  </Item>
                  {tested.includes(c.id) ? <Deliveries id={c.id} /> : null}
                </div>
              );
            })}
          </ItemGroup>
        </Section>
      )}
      {editing ? (
        <ChannelDialog
          channel={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
};

export const Route = createFileRoute("/_app/channels")({
  loader: ({ context }) => context.queryClient.ensureQueryData(channelsQuery),
  head: () => ({ meta: [{ title: "Channels · Warppulse" }] }),
  component: ChannelsPage,
});
