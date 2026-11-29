// Org-owned API keys for /api/v1 and the warppulse CLI. Better Auth's api-key plugin
// issues, hashes, rate-limits and verifies them; this module maps a key to an Actor.
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { apikey } from "@/db/auth-schema";
import type { Db } from "@/db/client";
import type { Auth } from "@/lib/auth-factory";

import { NotFoundError, requirePermission } from "./actor";
import type { Actor } from "./actor";
import { recordAudit } from "./audit";

const CONFIG_ID = "org";
const KEY_ROLES = ["editor", "viewer"] as const;

export const apiKeyInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  role: z.enum(KEY_ROLES, { error: "role must be editor or viewer" }),
});

const keyMeta = z.object({
  createdBy: z.string(),
  role: z.enum(KEY_ROLES),
});

const parseMeta = (raw: unknown) => {
  const value = typeof raw === "string" ? JSON.parse(raw) : raw;
  const parsed = keyMeta.safeParse(value);
  return parsed.success ? parsed.data : null;
};

/** The plaintext key is returned once; Better Auth stores only its hash. */
export const createOrgApiKey = async (
  db: Db,
  auth: Auth,
  actor: Actor,
  input: unknown
) => {
  requirePermission(actor, { apiKey: ["create"] });
  const data = apiKeyInput.parse(input);
  const created = await auth.api.createApiKey({
    body: {
      configId: CONFIG_ID,
      metadata: { createdBy: actor.userId, role: data.role },
      name: data.name,
      organizationId: actor.orgId,
      // Server-side call: the plugin re-checks this member's apiKey:create permission.
      userId: actor.userId,
    },
  });
  await recordAudit(db, actor, "apiKey.create", created.id, {
    name: data.name,
    role: data.role,
  });
  return { id: created.id, key: created.key };
};

export const listOrgApiKeys = async (db: Db, actor: Actor) => {
  requirePermission(actor, { apiKey: ["read"] });
  const rows = await db
    .select({
      createdAt: apikey.createdAt,
      id: apikey.id,
      lastRequest: apikey.lastRequest,
      metadata: apikey.metadata,
      name: apikey.name,
      start: apikey.start,
    })
    .from(apikey)
    .where(
      and(eq(apikey.referenceId, actor.orgId), eq(apikey.configId, CONFIG_ID))
    )
    .orderBy(desc(apikey.createdAt));
  return rows.map(({ metadata, ...r }) => ({
    ...r,
    role: parseMeta(metadata)?.role ?? "viewer",
  }));
};

export const deleteOrgApiKey = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { apiKey: ["delete"] });
  const owned = and(
    eq(apikey.id, id),
    eq(apikey.referenceId, actor.orgId),
    eq(apikey.configId, CONFIG_ID)
  );
  const [row] = await db
    .select({ name: apikey.name })
    .from(apikey)
    .where(owned);
  if (!row) {
    throw new NotFoundError("API key not found.");
  }
  await db.delete(apikey).where(owned);
  await recordAudit(db, actor, "apiKey.delete", id, { name: row.name });
};

/** Resolves `Authorization: Bearer wpk_…` to the org actor the key acts as, or null. */
export const actorFromApiKey = async (
  auth: Auth,
  authorization: string | null | undefined
): Promise<Actor | null> => {
  const key = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : "";
  if (!key) {
    return null;
  }
  const result = await auth.api.verifyApiKey({
    body: { configId: CONFIG_ID, key },
  });
  const meta = result.valid ? parseMeta(result.key?.metadata) : null;
  if (!(result.key && meta)) {
    return null;
  }
  return {
    orgId: result.key.referenceId,
    role: meta.role,
    userId: meta.createdBy,
  };
};
