import { IconFingerprint } from "@tabler/icons-react";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { authClient } from "@/lib/auth-client";

/** The passkey button, plus passkeys offered in the email field's autofill. */
export const PasskeySignIn = ({ next }: { next: string }) => {
  const router = useRouter();

  useEffect(() => {
    const offerInAutofill = async () => {
      const available =
        await globalThis.PublicKeyCredential?.isConditionalMediationAvailable?.();
      if (!available) {
        return;
      }
      // Errors here mean nobody picked one (or the button took over): stay quiet.
      const result = await authClient.signIn.passkey({ autoFill: true });
      if (result.data) {
        await router.navigate({ href: next });
      }
    };
    offerInAutofill();
  }, [next, router]);

  const signIn = async () => {
    const result = await authClient.signIn.passkey();
    if (result.error) {
      toast.add({
        title: result.error.message ?? "Passkey sign-in failed.",
        type: "error",
      });
      return;
    }
    await router.navigate({ href: next });
  };

  return (
    <Button onClick={signIn} type="button" variant="outline">
      <IconFingerprint data-icon="inline-start" />
      Sign in with a passkey
    </Button>
  );
};
