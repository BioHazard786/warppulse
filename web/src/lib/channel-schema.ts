// Client-safe validation for notification channels. Config is stored in the
// clear; secret is sealed before storage (protocol/PROTOCOL.md lists the shapes).
import { z } from "zod";

import { boundedInt } from "./form-errors";

const httpsUrl = z.url({ error: "Enter a valid URL", protocol: /^https?$/ });
const emailList = z
  .string()
  .trim()
  .refine(
    (s) => s.split(",").every((e) => z.email().safeParse(e.trim()).success),
    "Enter one or more emails separated by commas"
  );

const base = z.object({
  escalateAfterMinutes: boundedInt(0, 1440).default(0),
  name: z.string().trim().min(1, "Name is required").max(100),
  tags: z.array(z.string().trim().min(1).max(32)).max(20).default([]),
});

export const channelInput = z.discriminatedUnion("type", [
  base.extend({
    config: z.object({}).default({}),
    secret: z
      .object({ signingSecret: z.string().max(200).default(""), url: httpsUrl })
      .optional(),
    type: z.literal("webhook"),
  }),
  base.extend({
    config: z.object({
      chatId: z.string().trim().min(1, "Chat ID is required").max(64),
    }),
    secret: z
      .object({
        botToken: z
          .string({ error: "Bot token is required" })
          .trim()
          .min(1, "Bot token is required")
          .max(200),
      })
      .optional(),
    type: z.literal("telegram"),
  }),
  base.extend({
    config: z.object({}).default({}),
    secret: z.object({ webhookUrl: httpsUrl }).optional(),
    type: z.literal("discord"),
  }),
  base.extend({
    config: z.object({}).default({}),
    secret: z.object({ webhookUrl: httpsUrl }).optional(),
    type: z.literal("slack"),
  }),
  base.extend({
    config: z.object({ to: emailList }),
    secret: z.undefined().optional(),
    type: z.literal("email"),
  }),
  base.extend({
    config: z.object({
      server: httpsUrl.default("https://ntfy.sh"),
      topic: z
        .string()
        .trim()
        .min(1, "Topic is required")
        .max(64)
        .regex(/^[\w-]+$/, "Letters, digits, dashes and underscores only"),
    }),
    secret: z
      .object({ token: z.string().trim().max(200).default("") })
      .optional(),
    type: z.literal("ntfy"),
  }),
]);

export type ChannelInput = z.input<typeof channelInput>;

/** Types that cannot work without a secret on first save. */
export const SECRET_REQUIRED = new Set([
  "webhook",
  "telegram",
  "discord",
  "slack",
]);
