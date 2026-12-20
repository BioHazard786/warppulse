import { apiKey } from "@better-auth/api-key";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { admin, organization, twoFactor } from "better-auth/plugins";

import * as authSchema from "@/db/auth-schema";
import type { Db } from "@/db/client";
import { outbox } from "@/db/schema";
import { authorizeSignup, SignupDeniedError } from "@/server/domain/signup";

import { ac, roles } from "./access";
import { INVITATION_HEADER, SETUP_TOKEN_HEADER } from "./auth-headers";
import { tagBrave } from "./user-agent";

export interface AuthConfig {
  baseURL: string;
  db: Db;
  extraPlugins?: Parameters<typeof betterAuth>[0]["plugins"];
  secret: string;
  /** When set, the very first sign-up must send it as x-setup-token. */
  setupToken?: string;
}

const WEEK_SECONDS = 60 * 60 * 24 * 7;
/** Adding a passkey later than this after signing in asks for the password again. */
const FRESH_SECONDS = 60 * 5;

export const createAuth = (config: AuthConfig) =>
  betterAuth({
    appName: "Warppulse",
    baseURL: config.baseURL,
    database: drizzleAdapter(config.db, {
      provider: "sqlite",
      schema: authSchema,
    }),
    databaseHooks: {
      session: {
        create: {
          // Brave's user agent is identical to Chrome's; only Sec-CH-UA names it.
          before: (incoming, ctx) => {
            const headers = ctx?.headers ?? ctx?.request?.headers;
            return Promise.resolve({
              data: {
                ...incoming,
                userAgent: tagBrave(
                  incoming.userAgent ?? headers?.get("user-agent") ?? null,
                  headers?.get("sec-ch-ua") ?? null
                ),
              },
            });
          },
        },
      },
      user: {
        create: {
          // shortcut: two simultaneous first sign-ups could both become admin; add a post-create recheck if instances are ever exposed before setup.
          before: async (incoming, ctx) => {
            const headers = ctx?.headers ?? ctx?.request?.headers;
            try {
              const role = await authorizeSignup(
                config.db,
                {
                  email: incoming.email,
                  invitationId: headers?.get(INVITATION_HEADER),
                  setupToken: headers?.get(SETUP_TOKEN_HEADER),
                },
                { setupToken: config.setupToken }
              );
              return { data: { ...incoming, emailVerified: true, role } };
            } catch (error) {
              if (error instanceof SignupDeniedError) {
                throw new APIError("FORBIDDEN", { message: error.message });
              }
              throw error;
            }
          },
        },
      },
    },
    emailAndPassword: { enabled: true, minPasswordLength: 10 },
    plugins: [
      admin(),
      organization({
        ac,
        // Only the instance admin opens new client workspaces.
        allowUserToCreateOrganization: (u) =>
          (u as { role?: string | null }).role === "admin",
        creatorRole: "owner",
        roles,
        sendInvitationEmail: async ({
          email,
          id,
          inviter,
          organization: org,
        }) => {
          await config.db.insert(outbox).values({
            kind: "email",
            payload: {
              body: `${inviter.user.name} invited you to ${org.name} on Warppulse.\n\nAccept: ${config.baseURL}/invite/${id}\n`,
              subject: `You're invited to ${org.name} on Warppulse`,
              to: [email],
            },
          });
        },
      }),
      passkey({
        // A passkey replaces password and code, so it must check who is holding it.
        authenticatorSelection: { userVerification: "required" },
        origin: new URL(config.baseURL).origin,
        rpID: new URL(config.baseURL).hostname,
        rpName: "Warppulse",
      }),
      // Only password sign-in asks for the code; passkeys skip it.
      twoFactor({ issuer: "Warppulse" }),
      // Org-owned keys for /api/v1 and the warppulse CLI; metadata.role is the org role a key acts with.
      apiKey([
        {
          configId: "org",
          defaultPrefix: "wpk_",
          enableMetadata: true,
          rateLimit: { enabled: true, maxRequests: 300, timeWindow: 60_000 },
          references: "organization",
        },
      ]),
      ...(config.extraPlugins ?? []),
    ],
    rateLimit: { enabled: true, storage: "database" },
    secret: config.secret,
    session: { expiresIn: WEEK_SECONDS, freshAge: FRESH_SECONDS },
    trustedOrigins: [config.baseURL],
  });

export type Auth = ReturnType<typeof createAuth>;
