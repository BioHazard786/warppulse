import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { outbox, statusPages, subscribers } from "@/db/schema";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { NotFoundError } from "./actor";
import {
  confirmSubscriber,
  subscribe,
  subscriberCounts,
  unsubscribe,
} from "./subscribers";

const BASE = "https://pulse.example";

const setup = async () => {
  const db = createTestDb();
  const owner = await makeActor(db);
  const [page] = await db
    .insert(statusPages)
    .values({ organizationId: owner.orgId, slug: "acme", title: "Acme status" })
    .returning();
  return { db, owner, page };
};

describe("status page subscribers", () => {
  it("double opt-in for e-mail: pending until the confirmation link is opened", async () => {
    const { db, page } = await setup();
    await subscribe(
      db,
      page,
      { kind: "email", target: "Ann@Example.com " },
      BASE
    );

    const [row] = await db.select().from(subscribers);
    expect(row).toMatchObject({ confirmedAt: null, target: "ann@example.com" });
    const [mail] = await db.select().from(outbox);
    expect(mail.kind).toBe("email");
    expect(JSON.stringify(mail.payload)).toContain(
      `${BASE}/api/subscribe/confirm?token=${row.token}`
    );

    await expect(confirmSubscriber(db, row.token)).resolves.toMatchObject({
      slug: "acme",
    });
    const [confirmed] = await db.select().from(subscribers);
    expect(confirmed.confirmedAt).not.toBeNull();

    // Subscribing again once confirmed sends nothing new.
    await subscribe(
      db,
      page,
      { kind: "email", target: "ann@example.com" },
      BASE
    );
    await expect(db.select().from(outbox)).resolves.toHaveLength(1);
  });

  it("resends the confirmation while still pending", async () => {
    const { db, page } = await setup();
    const input = { kind: "email", target: "bob@example.com" } as const;
    await subscribe(db, page, input, BASE);
    await subscribe(db, page, input, BASE);
    await expect(db.select().from(subscribers)).resolves.toHaveLength(1);
    await expect(db.select().from(outbox)).resolves.toHaveLength(2);
  });

  it("accepts https webhooks straight away and rejects bad targets", async () => {
    const { db, page } = await setup();
    await subscribe(
      db,
      page,
      { kind: "webhook", target: "https://hooks.example.com/x" },
      BASE
    );
    const [row] = await db.select().from(subscribers);
    expect(row.confirmedAt).not.toBeNull();
    const bad = [
      { kind: "webhook", target: "http://hooks.example.com/x" },
      { kind: "webhook", target: "https://localhost/x" },
      { kind: "email", target: "not-an-email" },
      { kind: "sms", target: "+1555" },
    ];
    const results = await Promise.allSettled(
      bad.map((input) => subscribe(db, page, input, BASE))
    );
    expect(results.map((r) => r.status)).toStrictEqual(
      bad.map(() => "rejected")
    );
  });

  it("unsubscribes with the token in one click", async () => {
    const { db, page } = await setup();
    await subscribe(db, page, { kind: "email", target: "c@example.com" }, BASE);
    const [row] = await db.select().from(subscribers);
    await expect(unsubscribe(db, row.token)).resolves.toBe(true);
    await expect(unsubscribe(db, row.token)).resolves.toBe(false);
    await expect(confirmSubscriber(db, "nope")).resolves.toBeNull();
  });

  it("counts confirmed subscribers per page inside the actor's organization", async () => {
    const { db, owner, page } = await setup();
    const other = await makeActor(db);
    await subscribe(
      db,
      page,
      { kind: "webhook", target: "https://a.example/h" },
      BASE
    );
    await subscribe(db, page, { kind: "email", target: "p@example.com" }, BASE);
    await expect(subscriberCounts(db, owner, page.id)).resolves.toStrictEqual({
      confirmed: 1,
      pending: 1,
    });
    await expect(subscriberCounts(db, other, page.id)).rejects.toThrow(
      NotFoundError
    );
    await db.delete(statusPages).where(eq(statusPages.id, page.id));
    await expect(db.select().from(subscribers)).resolves.toHaveLength(0);
  });
});
