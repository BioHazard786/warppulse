import {
  IconApi,
  IconArrowsExchange,
  IconCertificate,
  IconDatabase,
  IconHeartbeat,
  IconInbox,
  IconLink,
  IconMailForward,
  IconPlug,
  IconRadar,
  IconServer2,
  IconSitemap,
  IconTag,
  IconWorld,
  IconWorldWww,
} from "@tabler/icons-react";
import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import type { ComponentType } from "react";

import { PostgresIcon, RedisIcon } from "@/components/brand-icons";
import { focusFirstError, useAppForm, withForm } from "@/components/form";
import { SimpleSelect } from "@/components/simple-select";
import { LabeledField, StatusDot, SubmitButton } from "@/components/status";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MONITOR_TYPES } from "@/db/schema";
import { emptyForm, monitorErrors, toMonitorInput } from "@/lib/monitor-form";
import type { MonitorFormState } from "@/lib/monitor-form";
import {
  DEFAULT_PORTS,
  DNS_RECORD_TYPES,
  HTTP_METHODS,
} from "@/lib/monitor-schema";
import type { MonitorInput } from "@/lib/monitor-schema";
import { agentsQuery, channelsQuery } from "@/lib/queries";

const TYPES: Record<
  string,
  {
    icon: ComponentType<{ className?: string }>;
    label: string;
    tint?: string;
  }
> = {
  dns: { icon: IconSitemap, label: "DNS", tint: "text-chart-3" },
  domain: { icon: IconWorld, label: "Domain", tint: "text-chart-4" },
  grpc: { icon: IconApi, label: "gRPC", tint: "text-chart-1" },
  http: { icon: IconWorldWww, label: "HTTP", tint: "text-chart-1" },
  imap: { icon: IconInbox, label: "IMAP", tint: "text-chart-5" },
  mysql: { icon: IconDatabase, label: "MySQL", tint: "text-chart-2" },
  ping: { icon: IconRadar, label: "Ping", tint: "text-chart-3" },
  postgres: { icon: PostgresIcon, label: "Postgres" },
  push: { icon: IconHeartbeat, label: "Push", tint: "text-chart-1" },
  redis: { icon: RedisIcon, label: "Redis" },
  smtp: { icon: IconMailForward, label: "SMTP", tint: "text-chart-5" },
  tcp: { icon: IconPlug, label: "TCP", tint: "text-chart-3" },
  tls: { icon: IconCertificate, label: "TLS cert", tint: "text-chart-4" },
  websocket: {
    icon: IconArrowsExchange,
    label: "WebSocket",
    tint: "text-chart-1",
  },
};
const HAS_PORT = new Set([
  "tcp",
  "tls",
  "smtp",
  "imap",
  "postgres",
  "mysql",
  "redis",
  "grpc",
]);
const MAIL_TLS = [
  { label: "STARTTLS", value: "starttls" },
  { label: "Implicit TLS", value: "tls" },
  { label: "None", value: "none" },
] as const;
const methodOptions = HTTP_METHODS.map((m) => ({ label: m, value: m }));

const HttpFields = withForm({
  defaultValues: emptyForm(),
  props: { hasSecret: false },
  render: function HttpFields({ form, hasSecret }) {
    return (
      <>
        <form.AppField name="url">
          {(field) => {
            const error = field.state.meta.errors.find(Boolean) as
              | string
              | undefined;
            return (
              <LabeledField error={error} htmlFor="url" label="Request">
                <ButtonGroup className="w-full">
                  <form.Field name="method">
                    {(method) => (
                      <SimpleSelect
                        className="w-28 font-mono"
                        id="method"
                        label="HTTP method"
                        onChange={method.handleChange}
                        options={methodOptions}
                        value={method.state.value}
                      />
                    )}
                  </form.Field>
                  <InputGroup>
                    <InputGroupInput
                      aria-invalid={error ? true : undefined}
                      className="font-mono"
                      id="url"
                      name="url"
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder="https://example.com/health"
                      type="url"
                      value={field.state.value}
                    />
                    <InputGroupAddon>
                      <IconLink />
                    </InputGroupAddon>
                  </InputGroup>
                </ButtonGroup>
              </LabeledField>
            );
          }}
        </form.AppField>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <form.AppField name="acceptStatus">
            {(field) => (
              <field.TextField
                className="font-mono"
                hint="Codes or ranges, e.g. 200-299,404"
                label="Accepted status codes"
              />
            )}
          </form.AppField>
          <form.AppField name="maxLatencyMs">
            {(field) => (
              <field.NumberField
                hint="Slower responses mark it degraded; 0 turns it off"
                label="Latency threshold"
                unit="ms"
              />
            )}
          </form.AppField>
        </div>
        <FieldSet>
          <FieldLegend>Response body</FieldLegend>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <form.AppField name="keyword">
              {(field) => (
                <field.TextField label="Must contain" placeholder="optional" />
              )}
            </form.AppField>
            <Field>
              <FieldLabel htmlFor="jsonPath">JSON path</FieldLabel>
              <div className="flex items-start gap-2">
                <form.AppField name="jsonPath">
                  {(field) => (
                    <field.CompactField
                      className="font-mono"
                      label="JSON path"
                      placeholder="data.status"
                    />
                  )}
                </form.AppField>
                <span className="text-muted-foreground flex h-8 items-center font-mono text-sm">
                  =
                </span>
                <form.AppField name="jsonExpected">
                  {(field) => (
                    <field.CompactField
                      className="font-mono"
                      label="Expected JSON value"
                      placeholder="ok"
                    />
                  )}
                </form.AppField>
              </div>
              <FieldDescription>Dot path, e.g. data.status</FieldDescription>
            </Field>
          </div>
          <form.Field name="keywordInvert">
            {(field) => (
              <Field orientation="horizontal">
                <Checkbox
                  checked={field.state.value}
                  id="keywordInvert"
                  onCheckedChange={(v) => field.handleChange(Boolean(v))}
                />
                <FieldLabel className="font-normal" htmlFor="keywordInvert">
                  Fail if the keyword is present instead
                </FieldLabel>
              </Field>
            )}
          </form.Field>
        </FieldSet>
        <form.AppField name="headersText">
          {(field) => (
            <field.TextareaField
              className="font-mono text-xs"
              hint="One per line: Name: value"
              label="Request headers"
              placeholder="Accept: application/json"
              rows={3}
            />
          )}
        </form.AppField>
        <form.AppField name="secretHeadersText">
          {(field) =>
            field.state.value === undefined ? (
              <LabeledField
                hint="Stored encrypted. Leave as is to keep the current value."
                htmlFor="replace-secret"
                label="Secret headers"
              >
                <div>
                  <Button
                    id="replace-secret"
                    onClick={() => field.handleChange("")}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {hasSecret
                      ? "Replace secret headers"
                      : "Add secret headers"}
                  </Button>
                </div>
              </LabeledField>
            ) : (
              <field.TextareaField
                className="font-mono text-xs"
                hint="Stored encrypted and never shown again, e.g. Authorization: Bearer …"
                label="Secret headers"
                placeholder="Authorization: Bearer …"
                rows={2}
              />
            )
          }
        </form.AppField>
        <form.Subscribe selector={(s) => s.values.method}>
          {(method) =>
            method === "GET" || method === "HEAD" ? null : (
              <form.AppField name="body">
                {(field) => (
                  <field.TextareaField
                    className="font-mono text-xs"
                    label="Request body"
                    rows={3}
                  />
                )}
              </form.AppField>
            )
          }
        </form.Subscribe>
        <form.AppField name="followRedirects">
          {(field) => <field.SwitchField label="Follow redirects" />}
        </form.AppField>
        <form.AppField name="ignoreTls">
          {(field) => (
            <field.SwitchField
              description="Accept self-signed or expired certificates."
              label="Ignore TLS errors"
            />
          )}
        </form.AppField>
      </>
    );
  },
});

const HostFields = withForm({
  defaultValues: emptyForm(),
  props: { type: "tcp" as MonitorFormState["type"] },
  render: function HostFields({ form, type }) {
    const host = (
      <form.AppField name="host">
        {(field) => (
          <field.TextField
            className="font-mono"
            icon={<IconServer2 />}
            label="Host"
            placeholder="db.example.com or 10.0.0.5"
          />
        )}
      </form.AppField>
    );
    if (!HAS_PORT.has(type)) {
      return host;
    }
    return (
      <div className="grid items-start gap-4 sm:grid-cols-[1fr_8rem]">
        {host}
        <form.AppField name="port">
          {(field) => <field.NumberField label="Port" />}
        </form.AppField>
      </div>
    );
  },
});

const WarnDays = withForm({
  defaultValues: emptyForm(),
  render: function WarnDays({ form }) {
    return (
      <form.AppField name="warnDays">
        {(field) => (
          <field.NumberField label="Alert before expiry" unit="days" />
        )}
      </form.AppField>
    );
  },
});

const DnsFields = withForm({
  defaultValues: emptyForm(),
  render: function DnsFields({ form }) {
    return (
      <>
        <HostFields form={form} type="dns" />
        <form.Field name="recordType">
          {(field) => (
            <Field>
              <FieldLabel>Record type</FieldLabel>
              <ToggleGroup
                aria-label="Record type"
                className="flex-wrap"
                onValueChange={(v) => v[0] && field.handleChange(v[0])}
                spacing={0}
                value={[field.state.value]}
                variant="outline"
              >
                {DNS_RECORD_TYPES.map((r) => (
                  <ToggleGroupItem
                    className="font-mono text-xs"
                    key={r}
                    value={r}
                  >
                    {r}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>
          )}
        </form.Field>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <form.AppField name="expected">
            {(field) => (
              <field.TextField
                className="font-mono"
                hint="Fails unless a record equals this"
                label="Expected value"
              />
            )}
          </form.AppField>
          <form.AppField name="resolver">
            {(field) => (
              <field.TextField
                className="font-mono"
                hint="ip:port, blank uses the system resolver"
                label="Resolver"
                placeholder="1.1.1.1:53"
              />
            )}
          </form.AppField>
        </div>
      </>
    );
  },
});

const TypeFields = withForm({
  defaultValues: emptyForm(),
  props: { hasSecret: false, type: "http" as MonitorFormState["type"] },
  render: function TypeFields({ form, hasSecret, type }) {
    if (type === "http") {
      return <HttpFields form={form} hasSecret={hasSecret} />;
    }
    if (type === "dns") {
      return <DnsFields form={form} />;
    }
    if (type === "domain") {
      return (
        <div className="grid items-start gap-4 sm:grid-cols-[1fr_12rem]">
          <form.AppField name="domain">
            {(field) => (
              <field.TextField
                className="font-mono"
                icon={<IconWorld />}
                label="Domain"
                placeholder="example.com"
              />
            )}
          </form.AppField>
          <WarnDays form={form} />
        </div>
      );
    }
    if (type === "websocket") {
      return (
        <form.AppField name="url">
          {(field) => (
            <field.TextField
              className="font-mono"
              icon={<IconLink />}
              label="URL"
              placeholder="wss://example.com/socket"
            />
          )}
        </form.AppField>
      );
    }
    if (type === "push") {
      return (
        <FieldDescription>
          Your job calls a secret URL every run. If no call arrives within the
          interval, the monitor goes down. The URL appears after you save.
        </FieldDescription>
      );
    }
    return (
      <>
        <HostFields form={form} type={type} />
        {type === "smtp" || type === "imap" ? (
          <form.AppField name="tlsMode">
            {(field) => (
              <field.RadioField label="Encryption" options={MAIL_TLS} />
            )}
          </form.AppField>
        ) : null}
        {type === "grpc" ? (
          <>
            <form.AppField name="service">
              {(field) => (
                <field.TextField
                  className="font-mono"
                  hint="Empty checks the whole server"
                  label="Health service name"
                  placeholder="my.package.Service"
                />
              )}
            </form.AppField>
            <form.AppField name="useTls">
              {(field) => <field.SwitchField label="TLS" />}
            </form.AppField>
          </>
        ) : null}
        {type === "tls" ? (
          <div className="max-w-xs">
            <WarnDays form={form} />
          </div>
        ) : null}
      </>
    );
  },
});

const ScheduleFields = withForm({
  defaultValues: emptyForm(),
  props: { type: "http" as MonitorFormState["type"] },
  render: function ScheduleFields({ form, type }) {
    const channels = useQuery({ ...channelsQuery, retry: false });
    const agents = useQuery({ ...agentsQuery, retry: false });
    return (
      <FieldGroup>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <form.AppField name="intervalSeconds">
            {(field) => <field.NumberField label="Interval" unit="s" />}
          </form.AppField>
          <form.AppField name="timeoutSeconds">
            {(field) => <field.NumberField label="Timeout" unit="s" />}
          </form.AppField>
          <form.AppField name="retries">
            {(field) => <field.NumberField label="Retries" unit="×" />}
          </form.AppField>
          <form.AppField name="remindMinutes">
            {(field) => (
              <field.NumberField
                hint="0 turns reminders off"
                label="Remind every"
                unit="min"
              />
            )}
          </form.AppField>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <form.AppField name="tagsText">
            {(field) => (
              <field.TextField
                hint="Channels with a matching tag alert for this monitor."
                icon={<IconTag />}
                label="Tags"
                placeholder="prod, api"
              />
            )}
          </form.AppField>
          {type === "push" ? null : (
            <form.AppField name="container">
              {(field) => (
                <field.TextField
                  className="font-mono"
                  hint="Its last 25 log lines are attached when an incident opens."
                  label="Container"
                  placeholder="api (optional)"
                />
              )}
            </form.AppField>
          )}
        </div>
        {channels.data && channels.data.length > 0 ? (
          <form.AppField name="channelIds">
            {(field) => (
              <field.ChipsField
                description="Alert these channels directly, on top of tag routing."
                items={channels.data.map((c) => ({
                  id: c.id,
                  label: (
                    <>
                      {c.name}
                      <span className="text-muted-foreground font-mono text-xs">
                        {c.type}
                      </span>
                    </>
                  ),
                }))}
                legend="Notify"
              />
            )}
          </form.AppField>
        ) : null}
        {type !== "push" && agents.data && agents.data.length > 0 ? (
          <form.AppField name="agentIds">
            {(field) => (
              <field.ChipsField
                description="None selected checks from this server only."
                items={agents.data.map((a) => ({
                  icon: <StatusDot status={a.online ? "up" : "paused"} />,
                  id: a.id,
                  label: (
                    <>
                      {a.name}
                      <span className="text-muted-foreground font-mono text-xs">
                        {a.location}
                      </span>
                    </>
                  ),
                }))}
                legend="Check from"
              />
            )}
          </form.AppField>
        ) : null}
        {type === "push" ? null : (
          <form.AppField name="latencyAnomaly">
            {(field) => (
              <field.SwitchField
                description="Alerts when the last hour's p95 latency is over twice the 7-day baseline."
                label="Latency anomaly alerts"
              />
            )}
          </form.AppField>
        )}
        <form.AppField name="enabled">
          {(field) => (
            <field.SwitchField
              description="Paused monitors keep their history but are not checked."
              label="Enabled"
            />
          )}
        </form.AppField>
      </FieldGroup>
    );
  },
});

export const MonitorForm = ({
  busy,
  hasSecret = false,
  initial,
  onSubmit,
  submitLabel,
}: {
  busy: boolean;
  hasSecret?: boolean;
  initial: MonitorFormState;
  onSubmit: (input: MonitorInput) => void;
  submitLabel: string;
}) => {
  const form = useAppForm({
    canSubmitWhenInvalid: true,
    defaultValues: initial,
    onSubmit: ({ value }) => {
      const { input } = toMonitorInput(value);
      if (input) {
        onSubmit(input);
      }
    },
    onSubmitInvalid: focusFirstError,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: ({ value }) => monitorErrors(value) },
  });
  const type = useStore(form.store, (s) => s.values.type);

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
            <CardTitle>What to check</CardTitle>
            <CardDescription>
              Pick a check type; the fields below follow it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <form.AppField name="name">
                {(field) => (
                  <field.TextField label="Name" placeholder="Production API" />
                )}
              </form.AppField>
              <Field>
                <FieldLabel>Type</FieldLabel>
                <ToggleGroup
                  aria-label="Type"
                  className="grid w-full grid-cols-2 sm:grid-cols-4 lg:grid-cols-7"
                  onValueChange={(v) => {
                    const [next] = v;
                    if (!next) {
                      return;
                    }
                    form.setFieldValue(
                      "type",
                      next as MonitorFormState["type"]
                    );
                    if (DEFAULT_PORTS[next]) {
                      form.setFieldValue("port", DEFAULT_PORTS[next]);
                    }
                  }}
                  spacing={2}
                  value={[type]}
                  variant="outline"
                >
                  {MONITOR_TYPES.map((t) => {
                    const TypeIcon = TYPES[t]?.icon ?? IconPlug;
                    return (
                      <ToggleGroupItem
                        className="h-auto flex-col gap-1.5 py-3"
                        key={t}
                        value={t}
                      >
                        <TypeIcon className={TYPES[t]?.tint} />
                        <span className="text-xs">{TYPES[t]?.label ?? t}</span>
                      </ToggleGroupItem>
                    );
                  })}
                </ToggleGroup>
              </Field>
              <TypeFields form={form} hasSecret={hasSecret} type={type} />
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Schedule and alerting</CardTitle>
            <CardDescription>
              An incident opens after the retries fail; reminders repeat until
              someone acknowledges it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ScheduleFields form={form} type={type} />
          </CardContent>
        </Card>

        <form.AppForm>
          <form.FormErrors />
        </form.AppForm>
        <Field orientation="horizontal">
          <SubmitButton busy={busy}>{submitLabel}</SubmitButton>
        </Field>
      </FieldGroup>
    </form>
  );
};
