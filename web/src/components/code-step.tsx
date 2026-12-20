import { IconDeviceMobile, IconKey } from "@tabler/icons-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";

import { AuthCard } from "@/components/auth-card";
import { OtpField } from "@/components/otp-field";
import { FormError, SubmitButton } from "@/components/status";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { authClient } from "@/lib/auth-client";
import { useAction } from "@/lib/use-action";

const CodeForm = ({
  backup,
  next,
  onSwitch,
}: {
  backup: boolean;
  next: string;
  onSwitch: () => void;
}) => {
  const navigate = useNavigate();
  const { busy, error, run } = useAction();

  const verify = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    return run(async () => {
      const res = await (backup
        ? authClient.twoFactor.verifyBackupCode({ code })
        : authClient.twoFactor.verifyTotp({ code }));
      if (res.error) {
        return res.error.message ?? "Invalid code.";
      }
      await navigate({ href: next });
    });
  };

  return (
    <form onSubmit={verify}>
      <FieldGroup>
        <Field>
          <div className="flex items-center justify-between gap-2">
            <FieldLabel htmlFor="code">
              {backup ? "Backup code" : "Verification code"}
            </FieldLabel>
            <Button
              onClick={onSwitch}
              size="xs"
              type="button"
              variant="outline"
            >
              {backup ? (
                <IconDeviceMobile data-icon="inline-start" />
              ) : (
                <IconKey data-icon="inline-start" />
              )}
              {backup ? "Use your app" : "Use a backup code"}
            </Button>
          </div>
          {backup ? (
            <InputGroup className="h-12">
              <InputGroupInput
                aria-invalid={error ? true : undefined}
                autoComplete="off"
                autoFocus
                className="text-center font-mono text-xl"
                id="code"
                name="code"
                required
              />
            </InputGroup>
          ) : (
            <OtpField
              autoFocus
              id="code"
              invalid={Boolean(error)}
              key={error}
              name="code"
            />
          )}
          <FieldDescription className="text-center">
            {backup
              ? "Enter one of the codes you saved. Each works once."
              : "Enter the 6-digit code from your authenticator app."}
          </FieldDescription>
        </Field>
        <FormError error={error} />
        <SubmitButton busy={busy}>Verify</SubmitButton>
        <p className="text-muted-foreground text-center text-sm">
          Wrong account?{" "}
          <Link
            className="hover:text-primary underline underline-offset-4 transition-colors"
            search={{ redirect: next }}
            to="/login"
          >
            Back to sign in
          </Link>
        </p>
      </FieldGroup>
    </form>
  );
};

/** The second sign-in step for accounts with two-factor on. */
export const CodeStep = ({ next }: { next: string }) => {
  const [backup, setBackup] = useState(false);
  return (
    <AuthCard
      description="Your password was accepted. One more step to sign in."
      title="Verify your sign-in"
    >
      {/* Keyed, so switching drops the other kind's error. */}
      <CodeForm
        backup={backup}
        key={String(backup)}
        next={next}
        onSwitch={() => setBackup((b) => !b)}
      />
    </AuthCard>
  );
};
