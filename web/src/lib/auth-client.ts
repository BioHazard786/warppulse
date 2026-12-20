import { passkeyClient } from "@better-auth/passkey/client";
import {
  adminClient,
  organizationClient,
  twoFactorClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import { ac, roles } from "./access";

export const authClient = createAuthClient({
  plugins: [
    adminClient(),
    organizationClient({ ac, roles }),
    passkeyClient(),
    twoFactorClient(),
  ],
});
