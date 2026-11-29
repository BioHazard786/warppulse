import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { db } from "@/db/index";
import type { ChannelInput } from "@/lib/channel-schema";

import {
  channelDeliveries,
  createChannel,
  deleteChannel,
  listChannels,
  sendTestNotification,
  updateChannel,
} from "../domain/channels";
import { secretKey } from "../env";
import { actorMiddleware } from "../middleware";

const byId = z.object({ id: z.string().min(1) });

export const listChannelsFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .handler(({ context }) => listChannels(db, context.actor));

export const createChannelFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator((input: ChannelInput) => input)
  .handler(({ context, data }) =>
    createChannel(db, context.actor, data, secretKey())
  );

export const updateChannelFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator((input: { channel: ChannelInput; id: string }) => input)
  .handler(({ context, data }) =>
    updateChannel(db, context.actor, data.id, data.channel, secretKey())
  );

export const deleteChannelFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(({ context, data }) => deleteChannel(db, context.actor, data.id));

export const testChannelFn = createServerFn({ method: "POST" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(({ context, data }) =>
    sendTestNotification(db, context.actor, data.id)
  );

export const channelDeliveriesFn = createServerFn({ method: "GET" })
  .middleware([actorMiddleware])
  .validator(byId)
  .handler(({ context, data }) =>
    channelDeliveries(db, context.actor, data.id)
  );
