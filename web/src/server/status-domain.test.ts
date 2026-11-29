import { beforeEach, describe, expect, it } from "vitest";

import type { Db } from "@/db/client";
import { createTestDb } from "@/test/db";
import { makeActor } from "@/test/factories";

import { createStatusPage } from "./domain/status-pages";
import { showsStatusAtRoot } from "./status-domain";

const BASE = "https://pulse.example";

describe(showsStatusAtRoot, () => {
  let db: Db;
  const at = (host: string, pathname = "/") =>
    showsStatusAtRoot(db, { baseUrl: BASE, host, pathname });

  beforeEach(async () => {
    db = createTestDb();
    const actor = await makeActor(db);
    await createStatusPage(db, actor, {
      domain: "status.client.com",
      slug: "client",
      title: "Client",
    });
    await createStatusPage(db, actor, {
      domain: "pulse.example",
      slug: "own",
      title: "Own",
    });
  });

  it("is true on a status page's domain, whatever the port or case", async () => {
    await expect(at("status.client.com")).resolves.toBeTruthy();
    await expect(at("Status.Client.com:8443")).resolves.toBeTruthy();
    await expect(at("status.client.com", "/about")).resolves.toBeTruthy();
  });

  it("is false on unknown hosts", async () => {
    await expect(at("other.example")).resolves.toBeFalsy();
    await expect(at("127.0.0.1:3000")).resolves.toBeFalsy();
  });

  it("never takes the dashboard's own root, even if a page claims that domain", async () => {
    await expect(at("pulse.example")).resolves.toBeFalsy();
  });

  it("leaves /status alone: an older Caddyfile redirects / there, and sending it back would loop", async () => {
    await expect(at("status.client.com", "/status")).resolves.toBeFalsy();
    await expect(at("status.client.com", "/status/")).resolves.toBeFalsy();
  });
});
