import { IconKey, IconMoodEmpty } from "@tabler/icons-react";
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
import { RadioCards } from "@/components/radio-cards";
import { SecretReveal } from "@/components/secret-reveal";
import {
  EmptyState,
  PageHeader,
  Section,
  SubmitButton,
} from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { ButtonGroup } from "@/components/ui/button-group";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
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
import { apiKeysQuery } from "@/lib/queries";
import { useCan } from "@/lib/use-actor";
import { createApiKeyFn, deleteApiKeyFn } from "@/server/functions/api-keys";

const ROLES = [
  {
    description: "Apply warppulse.yaml and change monitors",
    label: "Editor",
    value: "editor",
  },
  { description: "Read only", label: "Viewer", value: "viewer" },
] as const;

const NewKey = () => {
  const queryClient = useQueryClient();
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  const [key, setKey] = useState<string>();
  const create = useMutation({
    mutationFn: (data: { name: string; role: string }) =>
      createApiKeyFn({ data }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: async (res) => {
      setKey(res.key);
      await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
    },
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    create.mutate({
      name: String(new FormData(e.currentTarget).get("name")),
      role,
    });
    e.currentTarget.reset();
  };
  return (
    <Card className="mb-10">
      <CardHeader>
        <CardTitle>Create an API key</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="k-name">Name</FieldLabel>
              <ButtonGroup className="w-full">
                <InputGroup>
                  <InputGroupAddon>
                    <IconKey />
                  </InputGroupAddon>
                  <InputGroupInput
                    id="k-name"
                    name="name"
                    placeholder="GitHub Actions"
                    required
                  />
                </InputGroup>
                <SubmitButton busy={create.isPending}>Create key</SubmitButton>
              </ButtonGroup>
            </Field>
            <Field>
              <FieldLabel>Acts as</FieldLabel>
              <RadioCards
                className="sm:grid-cols-2"
                label="Acts as"
                onChange={setRole}
                options={ROLES}
                value={role}
              />
            </Field>
          </FieldGroup>
        </form>
        {key ? (
          <SecretReveal
            description="It is shown only once. Keep it somewhere safe."
            title="Your new API key"
          >
            <CopyField value={key} />
            <CopyField
              title="Use it with the warppulse CLI"
              value={`curl -fsSL ${window.location.origin}/install.sh | bash\nexport WARPPULSE_URL=${window.location.origin}\nexport WARPPULSE_API_KEY=${key}\nwarppulse apply -f warppulse.yaml`}
            />
          </SecretReveal>
        ) : null}
      </CardContent>
    </Card>
  );
};

const ApiKeysPage = () => {
  const { data } = useSuspenseQuery(apiKeysQuery);
  const allowed = useCan();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) => deleteApiKeyFn({ data: { id } }),
    onError: (e) => toast.add({ title: e.message, type: "error" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["api-keys"] }),
  });
  return (
    <>
      <PageHeader
        description="Keys for /api/v1 and the warppulse CLI. Each key belongs to this workspace and acts with the role you pick."
        title="API keys"
      />
      {allowed({ apiKey: ["create"] }) ? <NewKey /> : null}
      {data.length === 0 ? (
        <EmptyState icon={IconMoodEmpty} title="No API keys yet">
          Create one for CI, scripts or the warppulse CLI.
        </EmptyState>
      ) : (
        <Section aside={`${data.length} total`} title="Keys">
          <ItemGroup className="gap-2">
            {data.map((k) => (
              <Item key={k.id} variant="outline">
                <ItemMedia variant="icon">
                  <IconKey className="text-chart-4" />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>
                    {k.name}
                    <Badge variant="secondary">{k.role}</Badge>
                  </ItemTitle>
                  <ItemDescription>
                    <span className="font-mono">{k.start}…</span> ·{" "}
                    {k.lastRequest ? (
                      <>
                        used <When value={k.lastRequest} />
                      </>
                    ) : (
                      "never used"
                    )}
                  </ItemDescription>
                </ItemContent>
                {allowed({ apiKey: ["delete"] }) ? (
                  <ItemActions>
                    <ConfirmAction
                      confirmLabel="Revoke"
                      description="Anything still using this key stops working immediately."
                      onConfirm={() => remove.mutate(k.id)}
                      size="sm"
                      title={`Revoke "${k.name}"?`}
                    >
                      Revoke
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

export const Route = createFileRoute("/_app/api-keys")({
  loader: ({ context }) => context.queryClient.ensureQueryData(apiKeysQuery),
  head: () => ({ meta: [{ title: "API keys · Warppulse" }] }),
  component: ApiKeysPage,
});
