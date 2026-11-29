// Status page subscribers. The web app records them and sends the opt-in mail via the
// outbox; the engine announces incident updates to confirmed subscribers.
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";

import { and, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import type { Db } from "@/db/client";
import { outbox, statusPages, subscribers } from "@/db/schema";

import { NotFoundError, requirePermission } from "./actor";
import type { Actor } from "./actor";

// Anonymous visitors pick this URL and the engine POSTs to it, so obvious internal
// targets are refused here and the engine re-checks the resolved address when it connects.
const publicHttpsUrl = z
  .url({ error: "Enter an https URL", protocol: /^https$/u })
  .max(500)
  .refine((u) => {
    const host = new URL(u).hostname.replaceAll(/^\[|\]$/gu, "");
    return !(host === "localhost" || host.endsWith(".localhost") || isIP(host));
  }, "Use a public host name, not localhost or an IP address");

export const subscribeInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("email"),
    target: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  }),
  z.object({ kind: z.literal("webhook"), target: publicHttpsUrl }),
]);

type Page = Pick<typeof statusPages.$inferSelect, "id" | "title">;

const confirmMail = (page: Page, link: string) => ({
  body: `Confirm that you want updates from ${page.title}:\n\n${link}\n\nIf you did not ask for this, ignore this e-mail.\n`,
  subject: `Confirm your subscription to ${page.title}`,
});

export const subscribe = async (
  db: Db,
  page: Page,
  input: unknown,
  baseURL: string
) => {
  const data = subscribeInput.parse(input);
  const [existing] = await db
    .select()
    .from(subscribers)
    .where(
      and(
        eq(subscribers.statusPageId, page.id),
        eq(subscribers.kind, data.kind),
        eq(subscribers.target, data.target)
      )
    );
  if (existing?.confirmedAt) {
    return; // already subscribed; say nothing that reveals who follows the page
  }
  const token = existing?.token ?? randomBytes(24).toString("base64url");
  if (!existing) {
    await db.insert(subscribers).values({
      confirmedAt: data.kind === "webhook" ? new Date() : null,
      kind: data.kind,
      statusPageId: page.id,
      target: data.target,
      token,
    });
  }
  if (data.kind === "email") {
    const mail = confirmMail(
      page,
      `${baseURL}/api/subscribe/confirm?token=${token}`
    );
    await db
      .insert(outbox)
      .values({ kind: "email", payload: { ...mail, to: [data.target] } });
  }
};

/** Confirms a pending e-mail subscriber; returns the page so the caller can redirect. */
export const confirmSubscriber = async (db: Db, token: string) => {
  const [row] = await db
    .select({ id: subscribers.id, slug: statusPages.slug })
    .from(subscribers)
    .innerJoin(statusPages, eq(statusPages.id, subscribers.statusPageId))
    .where(eq(subscribers.token, token));
  if (!row) {
    return null;
  }
  await db
    .update(subscribers)
    .set({ confirmedAt: new Date() })
    .where(and(eq(subscribers.id, row.id), isNull(subscribers.confirmedAt)));
  return { slug: row.slug };
};

export const unsubscribe = async (db: Db, token: string) => {
  const removed = await db
    .delete(subscribers)
    .where(eq(subscribers.token, token))
    .returning({ id: subscribers.id });
  return removed.length > 0;
};

export const subscriberCounts = async (
  db: Db,
  actor: Actor,
  statusPageId: string
) => {
  requirePermission(actor, { statusPage: ["read"] });
  const [page] = await db
    .select({ id: statusPages.id })
    .from(statusPages)
    .where(
      and(
        eq(statusPages.id, statusPageId),
        eq(statusPages.organizationId, actor.orgId)
      )
    );
  if (!page) {
    throw new NotFoundError("Status page not found.");
  }
  const rows = await db
    .select({ confirmed: subscribers.confirmedAt, n: count() })
    .from(subscribers)
    .where(eq(subscribers.statusPageId, statusPageId))
    .groupBy(isNull(subscribers.confirmedAt));
  return {
    confirmed: rows.find((r) => r.confirmed !== null)?.n ?? 0,
    pending: rows.find((r) => r.confirmed === null)?.n ?? 0,
  };
};
