import { describe, expect, it } from "vitest";

import { can, ORG_ROLES } from "./access";

describe(can, () => {
  it("lets owners and admins manage members", () => {
    expect(can("owner", { member: ["create"] })).toBe(true);
    expect(can("admin", { member: ["create"] })).toBe(true);
    expect(can("editor", { member: ["create"] })).toBe(false);
  });

  it("lets editors change monitoring config but not members", () => {
    expect(can("editor", { monitor: ["create", "update", "delete"] })).toBe(
      true
    );
    expect(can("editor", { channel: ["update"] })).toBe(true);
    expect(can("editor", { statusPage: ["update"] })).toBe(true);
    expect(can("editor", { incident: ["update"] })).toBe(true);
  });

  it("keeps viewers read-only", () => {
    expect(can("viewer", { monitor: ["read"] })).toBe(true);
    expect(can("viewer", { channel: ["read"] })).toBe(true);
    expect(can("viewer", { monitor: ["create"] })).toBe(false);
    expect(can("viewer", { incident: ["update"] })).toBe(false);
  });

  it("hides notification channels and the audit log from clients", () => {
    expect(can("client", { monitor: ["read"] })).toBe(true);
    expect(can("client", { incident: ["read"] })).toBe(true);
    expect(can("client", { statusPage: ["read"] })).toBe(true);
    expect(can("client", { channel: ["read"] })).toBe(false);
    expect(can("client", { audit: ["read"] })).toBe(false);
    expect(can("client", { monitor: ["update"] })).toBe(false);
  });

  it("denies unknown roles", () => {
    expect(can("hacker", { monitor: ["read"] })).toBe(false);
  });

  it("supports a comma-separated multi-role member", () => {
    expect(can("client,editor", { monitor: ["update"] })).toBe(true);
  });

  it("exposes the role list for the invite form", () => {
    expect(ORG_ROLES).toEqual(["owner", "admin", "editor", "viewer", "client"]);
  });
});
