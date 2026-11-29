import { describe, expect, it } from "vitest";

import { channelErrors, emptyChannel, toChannelInput } from "./channel-form";
import { channelInput } from "./channel-schema";

const form = (patch: Partial<ReturnType<typeof emptyChannel>>) => ({
  ...emptyChannel(),
  name: "On-call",
  ...patch,
});

describe(toChannelInput, () => {
  it("splits values into config and secret and parses tags", () => {
    const input = toChannelInput(
      form({
        botToken: "123:abc",
        chatId: "-100",
        tagsText: "prod, api",
        type: "telegram",
      }),
      false
    );
    expect(channelInput.parse(input)).toMatchObject({
      config: { chatId: "-100" },
      secret: { botToken: "123:abc" },
      tags: ["prod", "api"],
    });
  });

  it("leaves the stored secret alone when nothing new is typed", () => {
    expect(
      toChannelInput(form({ type: "discord" }), true).secret
    ).toBeUndefined();
  });

  it("uses the default ntfy server when left blank", () => {
    const input = toChannelInput(form({ topic: "ops", type: "ntfy" }), false);
    expect(channelInput.parse(input).config).toStrictEqual({
      server: "https://ntfy.sh",
      topic: "ops",
    });
  });
});

describe(channelErrors, () => {
  it("puts each message on its own field", () => {
    expect(
      channelErrors(form({ name: "", type: "telegram" }), false)?.fields
    ).toStrictEqual({
      botToken: "Bot token is required",
      chatId: "Chat ID is required",
      name: "Name is required",
    });
    expect(
      channelErrors(form({ type: "discord" }), false)?.fields
    ).toHaveProperty("webhookUrl");
    expect(
      channelErrors(form({ to: "nope", type: "email" }), false)?.fields
    ).toHaveProperty("to");
  });

  it("does not ask again for a secret that is already stored", () => {
    expect(channelErrors(form({ type: "discord" }), true)).toBeUndefined();
  });
});
