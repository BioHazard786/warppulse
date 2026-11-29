import { describe, expect, it } from "vitest";

import { createTestDb } from "@/test/db";

import { createAuth } from "./auth-factory";
import { INVITATION_HEADER, SETUP_TOKEN_HEADER } from "./auth-headers";

const setup = (setupToken?: string) => {
  const db = createTestDb();
  const auth = createAuth({
    baseURL: "http://localhost:3000",
    db,
    secret: "test-secret-at-least-32-characters-long",
    setupToken,
  });
  const signUp = async (
    email: string,
    headers: Record<string, string> = {}
  ) => {
    const { headers: res, response } = await auth.api.signUpEmail({
      body: { email, name: email, password: "correct-horse-battery" },
      headers: new Headers(headers),
      returnHeaders: true,
    });
    const cookie = (res.get("set-cookie") ?? "").split(";")[0];
    return { session: new Headers({ cookie }), user: response.user };
  };
  return { auth, db, signUp };
};

describe("sign-up gating through Better Auth", () => {
  it("lets the first user claim the instance with the setup token and makes them admin", async () => {
    const { signUp } = setup("tok");
    await expect(signUp("first@x.com")).rejects.toThrow();
    const res = await signUp("first@x.com", { [SETUP_TOKEN_HEADER]: "tok" });
    expect((res.user as { role?: string }).role).toBe("admin");
  });

  it("blocks later uninvited sign-ups", async () => {
    const { signUp } = setup();
    await signUp("first@x.com");
    await expect(signUp("second@x.com")).rejects.toThrow(/invitation/i);
  });

  it("admits an invited user and queues the invitation email in the outbox", async () => {
    const { auth, db, signUp } = setup();
    const owner = await signUp("owner@x.com");
    const headers = owner.session;
    const org = await auth.api.createOrganization({
      body: { name: "Acme", slug: "acme" },
      headers,
    });
    const inv = await auth.api.createInvitation({
      body: { email: "client@x.com", organizationId: org?.id, role: "client" },
      headers,
    });
    const mails = await db.query.outbox.findMany();
    expect(mails).toHaveLength(1);
    expect(JSON.stringify(mails[0].payload)).toContain(`/invite/${inv.id}`);

    const res = await signUp("client@x.com", { [INVITATION_HEADER]: inv.id });
    expect((res.user as { role?: string }).role).toBe("user");
  });

  it("only lets the instance admin create organizations", async () => {
    const { auth, signUp } = setup();
    const owner = await signUp("owner@x.com");
    const ownerHeaders = owner.session;
    const org = await auth.api.createOrganization({
      body: { name: "Acme", slug: "acme" },
      headers: ownerHeaders,
    });
    const inv = await auth.api.createInvitation({
      body: { email: "ed@x.com", organizationId: org?.id, role: "editor" },
      headers: ownerHeaders,
    });
    const ed = await signUp("ed@x.com", { [INVITATION_HEADER]: inv.id });
    await expect(
      auth.api.createOrganization({
        body: { name: "Mine", slug: "mine" },
        headers: ed.session,
      })
    ).rejects.toThrow();
  });
});
