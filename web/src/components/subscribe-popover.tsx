import { IconBell, IconMail, IconRss, IconWebhook } from "@tabler/icons-react";
import { useHydrated } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";

import { CopyField } from "@/components/copy-field";
import { FormError, SubmitButton } from "@/components/status";
import { Button } from "@/components/ui/button";
import { FieldDescription, FieldGroup } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAction } from "@/lib/use-action";
import { subscribeFn } from "@/server/functions/public";

const KINDS = [
  { icon: IconMail, label: "Email", value: "email" },
  { icon: IconWebhook, label: "Webhook", value: "webhook" },
  { icon: IconRss, label: "RSS", value: "rss" },
] as const;
type Kind = (typeof KINDS)[number]["value"];

const FORMS = {
  email: {
    done: "Check your inbox to confirm the subscription.",
    hint: "One email per update. Unsubscribe with one click.",
    label: "Email address",
    placeholder: "you@example.com",
    type: "email",
  },
  webhook: {
    done: "Subscribed. Updates will be POSTed to your URL.",
    hint: "Every update arrives as a JSON POST.",
    label: "Webhook URL",
    placeholder: "https://…",
    type: "url",
  },
} as const;

const SubscribeForm = ({
  kind,
  slug,
}: {
  kind: "email" | "webhook";
  slug: string;
}) => {
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();
  const form = FORMS[kind];
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const target = String(new FormData(e.currentTarget).get("target"));
    return run(async () => {
      await subscribeFn({ data: { kind, slug, target } });
      setDone(true);
      return;
    });
  };
  if (done) {
    return <output className="text-sm">{form.done}</output>;
  }
  return (
    <form onSubmit={submit}>
      <FieldGroup className="gap-3">
        <InputGroup>
          <InputGroupInput
            aria-label={form.label}
            name="target"
            placeholder={form.placeholder}
            required
            type={form.type}
          />
          <InputGroupAddon>
            {kind === "email" ? <IconMail /> : <IconWebhook />}
          </InputGroupAddon>
        </InputGroup>
        <FieldDescription className="text-xs">{form.hint}</FieldDescription>
        <FormError error={error} />
        <SubmitButton busy={busy}>Subscribe</SubmitButton>
      </FieldGroup>
    </form>
  );
};

export const SubscribePopover = ({ slug }: { slug: string }) => {
  const [kind, setKind] = useState<Kind>("email");
  const hydrated = useHydrated();
  const feed = `/api/status/${slug}/feed`;
  return (
    <Popover>
      <PopoverTrigger render={<Button size="sm" variant="outline" />}>
        <IconBell data-icon="inline-start" />
        Get updates
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3 p-4">
        <PopoverHeader>
          <PopoverTitle>Hear about it first</PopoverTitle>
        </PopoverHeader>
        <ToggleGroup
          aria-label="Subscribe by"
          className="w-full"
          onValueChange={(v) => v[0] && setKind(v[0] as Kind)}
          spacing={0}
          value={[kind]}
          variant="outline"
        >
          {KINDS.map((k) => (
            <ToggleGroupItem className="flex-1" key={k.value} value={k.value}>
              <k.icon />
              {k.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {kind === "rss" ? (
          <CopyField
            value={hydrated ? `${window.location.origin}${feed}` : feed}
          />
        ) : (
          <SubscribeForm key={kind} kind={kind} slug={slug} />
        )}
      </PopoverContent>
    </Popover>
  );
};
