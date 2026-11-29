import { describe, expect, it } from "vitest";

import {
  emptyForm,
  formFromMonitor,
  monitorErrors,
  toMonitorInput,
} from "./monitor-form";
import { monitorInput } from "./monitor-schema";

describe(toMonitorInput, () => {
  it("builds a valid http input with parsed headers and tags", () => {
    const form = {
      ...emptyForm(),
      headersText: "X-Env: prod",
      name: "API",
      secretHeadersText: "Authorization: Bearer t",
      tagsText: "prod, api",
      url: "https://a.com/health",
    };
    const { input, error } = toMonitorInput(form);
    expect(error).toBeUndefined();
    expect(monitorInput.parse(input)).toMatchObject({
      config: { headers: { "X-Env": "prod" }, url: "https://a.com/health" },
      secretHeaders: { Authorization: "Bearer t" },
      tags: ["prod", "api"],
      type: "http",
    });
  });

  it("omits secret headers when the user left them untouched (keep stored value)", () => {
    const { input } = toMonitorInput({
      ...emptyForm(),
      name: "A",
      secretHeadersText: undefined,
      url: "https://a.com",
    });
    expect(input).not.toHaveProperty("secretHeaders");
  });

  it("builds the right config for each other type", () => {
    const base = { ...emptyForm(), host: "db.lan", name: "X", port: 5432 };
    expect(toMonitorInput({ ...base, type: "tcp" }).input?.config).toEqual({
      host: "db.lan",
      port: 5432,
    });
    expect(toMonitorInput({ ...base, type: "ping" }).input?.config).toEqual({
      host: "db.lan",
    });
    expect(
      toMonitorInput({ ...base, port: 8443, type: "tls", warnDays: 7 }).input
        ?.config
    ).toEqual({ host: "db.lan", port: 8443, warnDays: 7 });
    expect(
      toMonitorInput({ ...base, domain: "a.com", type: "domain", warnDays: 30 })
        .input?.config
    ).toEqual({ domain: "a.com", warnDays: 30 });
    expect(toMonitorInput({ ...base, type: "push" }).input?.config).toEqual({});
  });

  it("builds configs for the protocol checks", () => {
    const base = { ...emptyForm(), host: "svc.lan", name: "X", port: 25 };
    const configOf = (patch: Partial<typeof base>) =>
      toMonitorInput({ ...base, ...patch }).input?.config;
    expect(configOf({ tlsMode: "starttls", type: "smtp" })).toEqual({
      host: "svc.lan",
      port: 25,
      tls: "starttls",
    });
    expect(configOf({ port: 6379, type: "redis" })).toEqual({
      host: "svc.lan",
      port: 6379,
    });
    expect(
      configOf({ port: 50_051, service: "api", type: "grpc", useTls: false })
    ).toEqual({ host: "svc.lan", port: 50_051, service: "api", tls: false });
    expect(configOf({ type: "websocket", url: "wss://a.com/ws" })).toEqual({
      url: "wss://a.com/ws",
    });
  });

  it("reports malformed header text instead of throwing", () => {
    expect(
      toMonitorInput({ ...emptyForm(), headersText: "oops", name: "A" }).error
    ).toMatch(/line 1/);
  });
});

describe(formFromMonitor, () => {
  it("round-trips an existing http monitor without exposing the secret", () => {
    const form = formFromMonitor({
      agentIds: ["a1"],
      channelIds: ["c1"],
      config: { headers: { A: "1" }, method: "POST", url: "https://a.com" },
      container: "api",
      enabled: true,
      latencyAnomaly: true,
      intervalSeconds: 30,
      name: "API",
      remindMinutes: 0,
      retries: 1,
      tags: ["x"],
      timeoutSeconds: 5,
      type: "http",
    });
    expect(form).toMatchObject({
      headersText: "A: 1",
      method: "POST",
      secretHeadersText: undefined,
      tagsText: "x",
      url: "https://a.com",
    });
    expect(toMonitorInput(form).input).toMatchObject({
      agentIds: ["a1"],
      channelIds: ["c1"],
      container: "api",
      intervalSeconds: 30,
      latencyAnomaly: true,
      retries: 1,
    });
  });
});

describe(monitorErrors, () => {
  const errors = (patch: Partial<ReturnType<typeof emptyForm>>) =>
    monitorErrors({ ...emptyForm(), name: "A", ...patch })?.fields;

  it("accepts a valid monitor", () => {
    expect(errors({ url: "https://a.com" })).toBeUndefined();
  });

  it("puts each message on the field the user sees", () => {
    expect(errors({ intervalSeconds: 1, name: "", url: "nope" })).toStrictEqual(
      {
        intervalSeconds: "Must be at least 10",
        name: "Name is required",
        url: "Enter an http(s) URL",
      }
    );
    expect(errors({ host: "", port: 0, type: "tcp" })).toStrictEqual({
      host: "Host is required",
      port: "Must be at least 1",
    });
    expect(errors({ domain: "", type: "domain" })).toHaveProperty("domain");
    expect(errors({ host: "a", resolver: "x", type: "dns" })).toStrictEqual({
      resolver: "Use ip:port",
    });
  });

  it("points malformed headers and long tags at their text boxes", () => {
    const url = "https://a.com";
    expect(errors({ headersText: "oops", url })).toHaveProperty("headersText");
    expect(errors({ secretHeadersText: "oops", url })).toHaveProperty(
      "secretHeadersText"
    );
    expect(errors({ tagsText: "x".repeat(40), url })).toHaveProperty(
      "tagsText"
    );
  });
});
