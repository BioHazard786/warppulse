import { and, asc, desc, eq } from "drizzle-orm";

import type { Db } from "@/db/client";
import { notificationChannels, outbox } from "@/db/schema";
import { channelInput, SECRET_REQUIRED } from "@/lib/channel-schema";
import { sealSecret } from "@/lib/secrets";

import { NotFoundError, requirePermission } from "./actor";
import type { Actor } from "./actor";
import { recordAudit } from "./audit";

export const listChannels = async (db: Db, actor: Actor) => {
  requirePermission(actor, { channel: ["read"] });
  const rows = await db
    .select()
    .from(notificationChannels)
    .where(eq(notificationChannels.organizationId, actor.orgId))
    .orderBy(asc(notificationChannels.name));
  return rows.map(({ secret, organizationId: _org, ...r }) => ({
    ...r,
    hasSecret: secret !== null,
  }));
};

const findOwned = async (db: Db, actor: Actor, id: string) => {
  const [row] = await db
    .select()
    .from(notificationChannels)
    .where(
      and(
        eq(notificationChannels.id, id),
        eq(notificationChannels.organizationId, actor.orgId)
      )
    );
  if (!row) {
    throw new NotFoundError("Notification channel not found.");
  }
  return row;
};

const parse = (input: unknown, requireSecret: boolean) => {
  const data = channelInput.parse(input);
  if (requireSecret && SECRET_REQUIRED.has(data.type) && !data.secret) {
    throw new Error(`A ${data.type} channel needs its token or webhook URL.`);
  }
  return data;
};

export const createChannel = async (
  db: Db,
  actor: Actor,
  input: unknown,
  keyText: string
): Promise<string> => {
  requirePermission(actor, { channel: ["create"] });
  const data = parse(input, true);
  const [row] = await db
    .insert(notificationChannels)
    .values({
      config: data.config,
      escalateAfterMinutes: data.escalateAfterMinutes,
      name: data.name,
      organizationId: actor.orgId,
      secret: data.secret
        ? await sealSecret(keyText, JSON.stringify(data.secret))
        : null,
      tags: data.tags,
      type: data.type,
    })
    .returning({ id: notificationChannels.id });
  await recordAudit(db, actor, "channel.create", row.id, {
    name: data.name,
    type: data.type,
  });
  return row.id;
};

export const updateChannel = async (
  db: Db,
  actor: Actor,
  id: string,
  input: unknown,
  keyText: string
) => {
  requirePermission(actor, { channel: ["update"] });
  const current = await findOwned(db, actor, id);
  const data = parse(input, current.type !== channelInput.parse(input).type);
  const secret = data.secret
    ? await sealSecret(keyText, JSON.stringify(data.secret))
    : current.secret;
  await db
    .update(notificationChannels)
    .set({
      config: data.config,
      escalateAfterMinutes: data.escalateAfterMinutes,
      name: data.name,
      secret,
      tags: data.tags,
      type: data.type,
    })
    .where(eq(notificationChannels.id, id));
  await recordAudit(db, actor, "channel.update", id, { name: data.name });
};

export const deleteChannel = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { channel: ["delete"] });
  const current = await findOwned(db, actor, id);
  await db.delete(notificationChannels).where(eq(notificationChannels.id, id));
  await recordAudit(db, actor, "channel.delete", id, { name: current.name });
};

export const sendTestNotification = async (
  db: Db,
  actor: Actor,
  id: string
) => {
  requirePermission(actor, { channel: ["update"] });
  const channel = await findOwned(db, actor, id);
  await db.insert(outbox).values({
    channelId: id,
    kind: "notify",
    payload: {
      body: `If you can read this, the "${channel.name}" channel works.`,
      event: "test",
      timestamp: new Date().toISOString(),
      title: "Test notification from Warppulse",
    },
  });
};

/** The channel's latest deliveries, so the UI can show why a test did not arrive. */
export const channelDeliveries = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { channel: ["read"] });
  await findOwned(db, actor, id);
  return db
    .select({
      attempts: outbox.attempts,
      createdAt: outbox.createdAt,
      id: outbox.id,
      lastError: outbox.lastError,
      result: outbox.result,
    })
    .from(outbox)
    .where(eq(outbox.channelId, id))
    .orderBy(desc(outbox.id))
    .limit(5);
};
