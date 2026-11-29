import { z } from "zod";

export const statusPageInput = z.object({
  accentColor: z
    .string()
    .trim()
    .regex(/^#[\da-f]{6}$/i, "Use a hex colour like #2563eb")
    .or(z.literal(""))
    .default(""),
  components: z
    .array(
      z.object({
        displayName: z.string().trim().max(100).default(""),
        groupName: z.string().trim().max(100).default(""),
        monitorId: z.string().min(1),
      })
    )
    .max(200)
    .default([]),
  description: z.string().trim().max(1000).default(""),
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^([a-z\d](-*[a-z\d])*\.)+[a-z]{2,}$/,
      "Enter a bare host name like status.example.com"
    )
    .or(z.literal(""))
    .default(""),
  logoUrl: z
    .url({ error: "Enter an https:// URL", protocol: /^https$/ })
    .or(z.literal(""))
    .default(""),
  // undefined keeps the current passcode, "" removes it.
  passcode: z
    .string()
    .max(200)
    .refine((p) => p === "" || p.length >= 4, "At least 4 characters")
    .optional(),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z\d][a-z\d-]{0,62}$/, "Lowercase letters, digits and dashes"),
  title: z.string().trim().min(1, "Title is required").max(100),
});

export type StatusPageInput = z.input<typeof statusPageInput>;
