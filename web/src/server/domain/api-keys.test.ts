import { describe, expect, it } from "vitest";

import { createAuth } from "@/lib/auth-factory";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { ForbiddenError, NotFoundError } from "./actor";
import {
  actorFromApiKey,
  createOrgApiKey,
  deleteOrgApiKey,
  listOrgApiKeys,
} from "./api-keys";
import { listAudit } from "./audit";

const setup = () => {
  const db = createTestDb();
  const auth = createAuth({
    baseURL: "http://localhost:3000",
    db,
    secret: "test-secret-at-least-32-characters-long",
  });
  return { auth, db };
};

describe("organization api keys", () => {
  it("creates a key through Better Auth that resolves to an org actor", async () => {
    const { auth, db } = setup();
    const owner = await makeActor(db);
    const { key } = await createOrgApiKey(db, auth, owner, {
      name: "CI",
      role: "editor",
    });
    expect(key).toMatch(/^wpk_/u);

    const actor = await actorFromApiKey(auth, `Bearer ${key}`);
    expect(actor).toStrictEqual({
      orgId: owner.orgId,
      role: "editor",
      userId: owner.userId,
    });
    const [listed] = await listOrgApiKeys(db, owner);
    expect(listed).toMatchObject({ name: "CI", role: "editor" });
    expect(listed).not.toHaveProperty("key");
    // The audit log keeps the name and role, never the secret.
    const audit = JSON.stringify(await listAudit(db, owner));
    expect(audit).toContain("CI");
    expect(audit).not.toContain(key);
  });

  it("rejects missing, unknown and deleted keys", async () => {
    const { auth, db } = setup();
    const owner = await makeActor(db);
    const { id, key } = await createOrgApiKey(db, auth, owner, {
      name: "CI",
      role: "viewer",
    });
    const before = [
      await actorFromApiKey(auth, null),
      await actorFromApiKey(auth, "Bearer wpk_unknown"),
    ];
    await deleteOrgApiKey(db, owner, id);
    const after = await actorFromApiKey(auth, `Bearer ${key}`);
    expect([...before, after]).toStrictEqual([null, null, null]);
  });

  it("lets only owners and admins manage keys, never with an owner role", async () => {
    const { auth, db } = setup();
    const owner = await makeActor(db);
    const editor = await makeActor(db, "editor", owner.orgId);
    await expect(
      createOrgApiKey(db, auth, editor, { name: "x", role: "viewer" })
    ).rejects.toThrow(ForbiddenError);
    await expect(
      createOrgApiKey(db, auth, owner, { name: "x", role: "owner" })
    ).rejects.toThrow("role");
    await expect(listOrgApiKeys(db, editor)).rejects.toThrow(ForbiddenError);
  });

  it("keeps keys inside their organization", async () => {
    const { auth, db } = setup();
    const a = await makeActor(db);
    const b = await makeActor(db);
    const { id } = await createOrgApiKey(db, auth, a, {
      name: "CI",
      role: "viewer",
    });
    await expect(listOrgApiKeys(db, b)).resolves.toHaveLength(0);
    await expect(deleteOrgApiKey(db, b, id)).rejects.toThrow(NotFoundError);
  });
});
