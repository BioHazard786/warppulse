import { IconFingerprint, IconTrash } from "@tabler/icons-react";
import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";

import { PasswordInput } from "@/components/password-input";
import {
  FormError,
  LabeledField,
  Section,
  SubmitButton,
} from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { When } from "@/components/when";
import { authClient } from "@/lib/auth-client";
import { passkeysQuery } from "@/lib/queries";
import { useAction } from "@/lib/use-action";
import { describeDevice } from "@/lib/user-agent";
import { confirmPasswordFn } from "@/server/functions/session";

interface Result {
  error: { code?: string; message?: string } | null;
}

const assertOk = ({ error }: Result) => {
  if (error) {
    throw new Error(error.message ?? "That passkey change didn't work.");
  }
};

const onError = (e: Error) => toast.add({ title: e.message, type: "error" });

/** Shown when the sign-in is too old to add a passkey without asking again. */
const ConfirmPassword = ({
  onClose,
  onConfirmed,
}: {
  onClose: () => void;
  onConfirmed: () => void;
}) => {
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    return run(async () => {
      await confirmPasswordFn({ data: { password } });
      onConfirmed();
    });
  };
  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Confirm your password</DialogTitle>
          <DialogDescription>
            You signed in a while ago, so we check it&apos;s you before adding a
            passkey.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <FieldGroup>
            <LabeledField htmlFor="passkey-password" label="Password">
              <PasswordInput
                autoComplete="current-password"
                id="passkey-password"
                name="password"
                required
              />
            </LabeledField>
            <FormError error={error} />
            <DialogFooter>
              <Button onClick={onClose} type="button" variant="outline">
                Cancel
              </Button>
              <SubmitButton busy={busy}>Continue</SubmitButton>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export const Passkeys = ({ className }: { className?: string }) => {
  const { data: passkeys } = useSuspenseQuery(passkeysQuery);
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const done = (title: string) => {
    toast.add({ title, type: "success" });
    return queryClient.invalidateQueries(passkeysQuery);
  };
  const add = useMutation({
    mutationFn: async () => {
      const result: Result = await authClient.passkey.addPasskey({
        name: describeDevice(navigator.userAgent).label,
      });
      if (result.error?.code === "SESSION_NOT_FRESH") {
        setConfirming(true);
        return false;
      }
      assertOk(result);
      return true;
    },
    onError,
    onSuccess: (added) => (added ? done("Passkey added") : undefined),
  });
  const remove = useMutation({
    mutationFn: async (id: string) =>
      assertOk(await authClient.passkey.deletePasskey({ id })),
    onError,
    onSuccess: () => done("Passkey removed"),
  });

  return (
    <Section
      aside={`${passkeys.length} added`}
      className={className}
      title="Passkeys"
    >
      <ItemGroup>
        {passkeys.map((key) => (
          <Item key={key.id} variant="outline">
            <ItemMedia variant="icon">
              <IconFingerprint />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{key.name ?? "Passkey"}</ItemTitle>
              {key.createdAt ? (
                <ItemDescription>
                  Added <When value={key.createdAt} />
                </ItemDescription>
              ) : null}
            </ItemContent>
            <ItemActions>
              <Button
                aria-label={`Remove ${key.name ?? "passkey"}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(key.id)}
                size="icon-sm"
                variant="ghost"
              >
                <IconTrash />
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
      <div>
        <Button disabled={add.isPending} onClick={() => add.mutate()}>
          {add.isPending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <IconFingerprint data-icon="inline-start" />
          )}
          Add a passkey
        </Button>
      </div>
      {confirming ? (
        <ConfirmPassword
          onClose={() => setConfirming(false)}
          onConfirmed={() => {
            setConfirming(false);
            add.mutate();
          }}
        />
      ) : null}
    </Section>
  );
};
