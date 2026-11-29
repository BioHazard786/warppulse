import type { ChannelType } from "@/db/schema";

import { channelInput, SECRET_REQUIRED } from "./channel-schema";
import type { ChannelInput } from "./channel-schema";
import { fieldErrors } from "./form-errors";
import { parseTags } from "./format";

/** Flat form state: every provider's fields side by side, only the chosen type's are used. */
export interface ChannelFormState {
  botToken: string;
  chatId: string;
  escalateAfterMinutes: number;
  name: string;
  server: string;
  signingSecret: string;
  tagsText: string;
  to: string;
  token: string;
  topic: string;
  type: ChannelType;
  url: string;
  webhookUrl: string;
}

export const emptyChannel = (): ChannelFormState => ({
  botToken: "",
  chatId: "",
  escalateAfterMinutes: 0,
  name: "",
  server: "",
  signingSecret: "",
  tagsText: "",
  to: "",
  token: "",
  topic: "",
  type: "webhook",
  url: "",
  webhookUrl: "",
});

export interface ChannelField {
  hint?: string;
  key: Exclude<
    keyof ChannelFormState,
    "escalateAfterMinutes" | "name" | "tagsText" | "type"
  >;
  label: string;
  secret: boolean;
  url?: boolean;
}

/** Field definitions per provider: where the value lives and whether it is secret. */
export const CHANNEL_FIELDS: Record<ChannelType, ChannelField[]> = {
  discord: [
    { key: "webhookUrl", label: "Webhook URL", secret: true, url: true },
  ],
  email: [
    {
      hint: "Comma separated. Uses the engine's SMTP settings.",
      key: "to",
      label: "Recipients",
      secret: false,
    },
  ],
  ntfy: [
    {
      hint: "Blank uses https://ntfy.sh",
      key: "server",
      label: "Server",
      secret: false,
      url: true,
    },
    { key: "topic", label: "Topic", secret: false },
    {
      hint: "Only for protected topics",
      key: "token",
      label: "Access token",
      secret: true,
    },
  ],
  slack: [
    {
      key: "webhookUrl",
      label: "Incoming webhook URL",
      secret: true,
      url: true,
    },
  ],
  telegram: [
    {
      hint: "From @BotFather",
      key: "botToken",
      label: "Bot token",
      secret: true,
    },
    {
      hint: "User, group or channel id, e.g. -1001234567890",
      key: "chatId",
      label: "Chat ID",
      secret: false,
    },
  ],
  webhook: [
    { key: "url", label: "URL", secret: true, url: true },
    {
      hint: "Signs requests with X-Warppulse-Signature (see PROTOCOL.md)",
      key: "signingSecret",
      label: "Signing secret",
      secret: true,
    },
  ],
};

interface ExistingChannel {
  config: Record<string, unknown>;
  escalateAfterMinutes: number;
  name: string;
  tags: string[];
  type: ChannelType;
}

export const formFromChannel = (c: ExistingChannel): ChannelFormState => ({
  ...emptyChannel(),
  ...(c.config as Partial<ChannelFormState>),
  escalateAfterMinutes: c.escalateAfterMinutes,
  name: c.name,
  tagsText: c.tags.join(", "),
  type: c.type,
});

/** `hasSecret`: a secret for this type is stored, so leaving its fields blank keeps it. */
export const toChannelInput = (
  f: ChannelFormState,
  hasSecret: boolean
): ChannelInput => {
  const config: Record<string, string> = {};
  const secret: Record<string, string> = {};
  for (const { key, secret: isSecret } of CHANNEL_FIELDS[f.type]) {
    const value = f[key].trim();
    if (isSecret) {
      if (value) {
        secret[key] = value;
      }
    } else if (value || key !== "server") {
      config[key] = value;
    }
  }
  const sendSecret =
    Object.keys(secret).length > 0 ||
    (SECRET_REQUIRED.has(f.type) && !hasSecret);
  return {
    config,
    escalateAfterMinutes: f.escalateAfterMinutes,
    name: f.name,
    secret: sendSecret ? secret : undefined,
    tags: parseTags(f.tagsText),
    type: f.type,
  } as ChannelInput;
};

export const channelErrors = (f: ChannelFormState, hasSecret: boolean) =>
  fieldErrors(channelInput.safeParse(toChannelInput(f, hasSecret)), (path) =>
    path[0] === "tags" ? "tagsText" : String(path.at(-1))
  );
