import {
  IconMapPin,
  IconMoodEmpty,
  IconPlus,
  IconServer2,
} from "@tabler/icons-react";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";

import { ConfirmAction } from "@/components/confirm-action";
import { CopyField } from "@/components/copy-field";
import { SecretReveal } from "@/components/secret-reveal";
import {
  EmptyState,
  LabeledField,
  PageHeader,
  Section,
  StatusBadge,
  SubmitButton,
} from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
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
import { agentsQuery } from "@/lib/queries";
import { useCan } from "@/lib/use-actor";
import { createAgentFn, deleteAgentFn } from "@/server/functions/agents";

const runCommand = (token: string) => {
  const hub = `${window.location.origin.replace(/^http/u, "ws")}/agent/ws`;
  return [
    "docker run -d --name warppulse-agent --restart unless-stopped --no-healthcheck \\",
    `  -e WARPPULSE_HUB_URL=${hub} \\`,
    `  -e WARPPULSE_AGENT_TOKEN=${token} \\`,
    "  --entrypoint /warppulse-agent ghcr.io/biohazard786/warppulse-engine:latest",
  ].join("\n");
};

const NewAgent = () => {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string>();
  const create = useMutation({
    mutationFn: (data: { location: string; name: string }) =>
      createAgentFn({ data }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async (res) => {
      setToken(res.token);
      await queryClient.invalidateQueries({ queryKey: ["agents"] });
    },
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    create.mutate({
      location: String(form.get("location")),
      name: String(form.get("name")),
    });
    e.currentTarget.reset();
  };
  return (
    <Card className="mb-10">
      <CardHeader>
        <CardTitle>Add an agent</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit}>
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <LabeledField htmlFor="a-name" label="Name">
                <InputGroup>
                  <InputGroupAddon>
                    <IconServer2 />
                  </InputGroupAddon>
                  <InputGroupInput
                    id="a-name"
                    name="name"
                    placeholder="Frankfurt VPS"
                    required
                  />
                </InputGroup>
              </LabeledField>
              <LabeledField
                hint="Letters, digits, dots and dashes"
                htmlFor="a-location"
                label="Location"
              >
                <InputGroup>
                  <InputGroupAddon>
                    <IconMapPin />
                  </InputGroupAddon>
                  <InputGroupInput
                    className="font-mono"
                    id="a-location"
                    name="location"
                    pattern="[\w.\-]+"
                    placeholder="eu-central"
                    required
                  />
                </InputGroup>
              </LabeledField>
            </div>
            <Field orientation="horizontal">
              <SubmitButton busy={create.isPending}>
                <IconPlus data-icon="inline-start" />
                Create agent
              </SubmitButton>
            </Field>
          </FieldGroup>
        </form>
        {token ? (
          <SecretReveal
            description="The token is shown only once. The agent only makes outbound connections, so it works behind NAT."
            title="Run this on the probe host"
          >
            <CopyField title="docker run" value={runCommand(token)} />
          </SecretReveal>
        ) : null}
      </CardContent>
    </Card>
  );
};

const AgentsPage = () => {
  const { data } = useSuspenseQuery(agentsQuery);
  const allowed = useCan();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) => deleteAgentFn({ data: { id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["agents"] }),
  });
  return (
    <>
      <PageHeader
        description="Remote probes. A monitor assigned to agents is checked from each of them; it is down only when every location fails, and degraded when only some do."
        title="Agents"
      />
      {allowed({ agent: ["create"] }) ? <NewAgent /> : null}
      {data.length === 0 ? (
        <EmptyState icon={IconMoodEmpty} title="No agents yet">
          Add one to check monitors from another network or region.
        </EmptyState>
      ) : (
        <Section
          aside={`${data.filter((a) => a.online).length} of ${data.length} online`}
          title="Agents"
        >
          <ItemGroup className="gap-2">
            {data.map((a) => (
              <Item key={a.id} variant="outline">
                <ItemMedia variant="icon">
                  <IconServer2 className="text-chart-3" />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>
                    {a.name}
                    <Badge variant="secondary">{a.location}</Badge>
                  </ItemTitle>
                  <ItemDescription>
                    {a.lastSeenAt ? (
                      <>
                        last seen <When value={a.lastSeenAt} />
                      </>
                    ) : (
                      "never connected"
                    )}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <StatusBadge
                    label={a.online ? "Online" : "Offline"}
                    status={a.online ? "up" : "paused"}
                  />
                  {allowed({ agent: ["delete"] }) ? (
                    <ConfirmAction
                      confirmLabel="Remove"
                      description="Monitors assigned to it stop being checked from this location."
                      onConfirm={() => remove.mutate(a.id)}
                      size="sm"
                      title={`Remove ${a.name}?`}
                    >
                      Remove
                    </ConfirmAction>
                  ) : null}
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        </Section>
      )}
    </>
  );
};

export const Route = createFileRoute("/_app/agents")({
  loader: ({ context }) => context.queryClient.ensureQueryData(agentsQuery),
  head: () => ({ meta: [{ title: "Agents · Warppulse" }] }),
  component: AgentsPage,
});
