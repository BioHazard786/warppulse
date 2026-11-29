import { describe, expect, it } from "vitest";

import { createAuth } from "@/lib/auth-factory";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { handleApi } from "./api-v1";
import { ForbiddenError } from "./domain/actor";
import { createOrgApiKey } from "./domain/api-keys";

const setup = async () => {
  const db = createTestDb();
  const auth = createAuth({
    baseURL: "http://localhost:3000",
    db,
    secret: "test-secret-at-least-32-characters-long",
  });
  const owner = await makeActor(db);
  const { key } = await createOrgApiKey(db, auth, owner, {
    name: "CI",
    role: "viewer",
  });
  const request = (bearer?: string) =>
    new Request("http://x/api/v1/thing", {
      headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
    });
  return { auth, db, key, owner, request };
};

describe(handleApi, () => {
  it("runs the handler as the key's org actor", async () => {
    const { auth, db, key, owner, request } = await setup();
    const res = await handleApi({ auth, db }, request(key), (actor) =>
      Response.json(actor)
    );
    await expect(res.json()).resolves.toMatchObject({
      orgId: owner.orgId,
      role: "viewer",
    });
  });

  it("maps auth and domain failures to status codes", async () => {
    const { auth, db, key, request } = await setup();
    const statuses = await Promise.all([
      handleApi({ auth, db }, request(), () => new Response("ok")),
      handleApi({ auth, db }, request("wpk_bad"), () => new Response("ok")),
      handleApi({ auth, db }, request(key), () => {
        throw new ForbiddenError();
      }),
      handleApi({ auth, db }, request(key), () => {
        throw new Error("API: config.url bad");
      }),
    ]);
    expect(statuses.map((r) => r.status)).toStrictEqual([401, 401, 403, 400]);
  });
});
