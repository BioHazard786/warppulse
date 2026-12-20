import { IconMail } from "@tabler/icons-react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import type { FormEvent } from "react";
import { z } from "zod";

import { AuthCard } from "@/components/auth-card";
import { CodeStep } from "@/components/code-step";
import { PasskeySignIn } from "@/components/passkey-sign-in";
import { PasswordInput } from "@/components/password-input";
import { FormError, LabeledField, SubmitButton } from "@/components/status";
import { FieldGroup } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { authClient } from "@/lib/auth-client";
import { useAction } from "@/lib/use-action";
import { needsSetupFn } from "@/server/functions/session";

/** Only same-site paths, so ?redirect= cannot bounce users to another origin. */
const safeRedirect = (url: unknown) =>
  typeof url === "string" && url.startsWith("/") && !url.startsWith("//")
    ? url
    : "/";

const LoginPage = () => {
  const { redirect: to, step } = Route.useSearch();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();

  const signIn = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    return run(async () => {
      const res = await authClient.signIn.email({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (res.error) {
        return res.error.message ?? "Sign-in failed.";
      }
      if ("twoFactorRedirect" in (res.data ?? {})) {
        await navigate({
          search: { redirect: to, step: "2fa" },
          to: "/login",
        });
        return;
      }
      await navigate({ href: to });
    });
  };

  if (step) {
    return <CodeStep next={to} />;
  }

  return (
    <AuthCard title="Sign in">
      <form onSubmit={signIn}>
        <FieldGroup>
          <LabeledField htmlFor="email" label="Email">
            <InputGroup>
              <InputGroupAddon>
                <IconMail />
              </InputGroupAddon>
              <InputGroupInput
                autoComplete="username webauthn"
                autoFocus
                id="email"
                name="email"
                placeholder="you@example.com"
                required
                type="email"
              />
            </InputGroup>
          </LabeledField>
          <LabeledField htmlFor="password" label="Password">
            <PasswordInput
              autoComplete="current-password"
              id="password"
              name="password"
              required
            />
          </LabeledField>
          <FormError error={error} />
          <SubmitButton busy={busy}>Sign in</SubmitButton>
          <PasskeySignIn next={to} />
        </FieldGroup>
      </form>
    </AuthCard>
  );
};

export const Route = createFileRoute("/login")({
  validateSearch: z.object({
    redirect: z.string().optional().transform(safeRedirect),
    step: z.enum(["2fa"]).optional(),
  }),
  beforeLoad: async () => {
    if (await needsSetupFn()) {
      throw redirect({ to: "/setup" });
    }
  },
  head: () => ({ meta: [{ title: "Sign in · Warppulse" }] }),
  component: LoginPage,
});
