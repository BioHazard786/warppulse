import { createHmac } from "node:crypto";

import { hashPassword, verifyPassword } from "better-auth/crypto";
import { and, asc, desc, eq, gte, inArray, ne, or } from "drizzle-orm";

import type { Db } from "@/db/client";
import {
  incidents,
  incidentUpdates,
  monitors,
  monitorState,
  statusPageComponents,
  statusPages,
} from "@/db/schema";
import { statusPageInput } from "@/lib/status-page-schema";

import { NotFoundError, requirePermission } from "./actor";
import type { Actor } from "./actor";
import { recordAudit } from "./audit";
import {
  maintenanceShare,
  orgMaintenance,
  windowOccurrence,
} from "./maintenance";
import { dailyStrip } from "./stats";
import { subscriberCounts } from "./subscribers";

const DAY = 86_400_000;
const HISTORY_DAYS = 90;
const UPCOMING_DAYS = 30;

export const listStatusPages = async (db: Db, actor: Actor) => {
  requirePermission(actor, { statusPage: ["read"] });
  return db
    .select({
      domain: statusPages.domain,
      id: statusPages.id,
      logoUrl: statusPages.logoUrl,
      slug: statusPages.slug,
      title: statusPages.title,
    })
    .from(statusPages)
    .where(eq(statusPages.organizationId, actor.orgId))
    .orderBy(asc(statusPages.title));
};

const findOwned = async (db: Db, actor: Actor, id: string) => {
  const [row] = await db
    .select()
    .from(statusPages)
    .where(
      and(eq(statusPages.id, id), eq(statusPages.organizationId, actor.orgId))
    );
  if (!row) {
    throw new NotFoundError("Status page not found.");
  }
  return row;
};

export const getStatusPage = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { statusPage: ["read"] });
  const { passcodeHash, ...page } = await findOwned(db, actor, id);
  const components = await db
    .select()
    .from(statusPageComponents)
    .where(eq(statusPageComponents.statusPageId, id))
    .orderBy(asc(statusPageComponents.position));
  return {
    ...page,
    components,
    hasPasscode: passcodeHash !== null,
    subscribers: await subscriberCounts(db, actor, page.id),
  };
};

const saveData = async (
  db: Db,
  actor: Actor,
  input: unknown,
  currentHash: string | null
) => {
  const data = statusPageInput.parse(input);
  const ids = [...new Set(data.components.map((c) => c.monitorId))];
  if (ids.length > 0) {
    const owned = await db
      .select({ id: monitors.id })
      .from(monitors)
      .where(
        and(inArray(monitors.id, ids), eq(monitors.organizationId, actor.orgId))
      );
    if (owned.length !== ids.length) {
      throw new NotFoundError("Monitor not found.");
    }
  }
  const passcodeHash =
    data.passcode === undefined
      ? currentHash
      : data.passcode === ""
        ? null
        : await hashPassword(data.passcode);
  return {
    components: data.components,
    row: {
      accentColor: data.accentColor || null,
      description: data.description || null,
      domain: data.domain || null,
      logoUrl: data.logoUrl || null,
      passcodeHash,
      slug: data.slug,
      title: data.title,
    },
  };
};

const friendlyUnique = (error: unknown): never => {
  const text = String((error as { cause?: unknown })?.cause ?? error);
  if (text.includes("UNIQUE") && text.includes("domain")) {
    throw new Error("That domain is already used by another status page.");
  }
  if (text.includes("UNIQUE")) {
    throw new Error("That slug is already taken.");
  }
  throw error;
};

const writeComponents = async (
  db: Db,
  pageId: string,
  components: { displayName: string; groupName: string; monitorId: string }[]
) => {
  await db
    .delete(statusPageComponents)
    .where(eq(statusPageComponents.statusPageId, pageId));
  if (components.length > 0) {
    await db.insert(statusPageComponents).values(
      components.map((c, position) => ({
        displayName: c.displayName || null,
        groupName: c.groupName || null,
        monitorId: c.monitorId,
        position,
        statusPageId: pageId,
      }))
    );
  }
};

export const createStatusPage = async (
  db: Db,
  actor: Actor,
  input: unknown
) => {
  requirePermission(actor, { statusPage: ["create"] });
  const { components, row } = await saveData(db, actor, input, null);
  const [created] = await db
    .insert(statusPages)
    .values({ ...row, organizationId: actor.orgId })
    .returning({ id: statusPages.id })
    .catch(friendlyUnique);
  await writeComponents(db, created.id, components);
  await recordAudit(db, actor, "statusPage.create", created.id, {
    slug: row.slug,
  });
  return created.id;
};

export const updateStatusPage = async (
  db: Db,
  actor: Actor,
  id: string,
  input: unknown
) => {
  requirePermission(actor, { statusPage: ["update"] });
  const current = await findOwned(db, actor, id);
  const { components, row } = await saveData(
    db,
    actor,
    input,
    current.passcodeHash
  );
  await db
    .update(statusPages)
    .set(row)
    .where(eq(statusPages.id, id))
    .catch(friendlyUnique);
  await writeComponents(db, id, components);
  await recordAudit(db, actor, "statusPage.update", id, { slug: row.slug });
};

export const deleteStatusPage = async (db: Db, actor: Actor, id: string) => {
  requirePermission(actor, { statusPage: ["delete"] });
  const current = await findOwned(db, actor, id);
  await db.delete(statusPages).where(eq(statusPages.id, id));
  await recordAudit(db, actor, "statusPage.delete", id, { slug: current.slug });
};

// --- public side (no session; callers are anonymous visitors) ---

export type PublicPage = typeof statusPages.$inferSelect;

export const findPublicPage = async (
  db: Db,
  by: { slug: string } | { domain: string }
): Promise<PublicPage | null> => {
  const where =
    "slug" in by
      ? eq(statusPages.slug, by.slug)
      : eq(statusPages.domain, by.domain.toLowerCase());
  const [row] = await db.select().from(statusPages).where(where);
  return row ?? null;
};

/** Caddy's on-demand TLS "ask" hook: only issue certificates for configured domains. */
export const isKnownDomain = async (db: Db, domain: string) =>
  (await findPublicPage(db, { domain })) !== null;

export const verifyPasscode = (
  page: Pick<PublicPage, "passcodeHash">,
  passcode: string
) =>
  page.passcodeHash
    ? verifyPassword({ hash: page.passcodeHash, password: passcode })
    : Promise.resolve(true);

/** Cookie value proving the visitor knew the passcode; rotating the passcode invalidates it. */
export const passcodeToken = (
  secret: string,
  page: { id: string; passcodeHash: string | null }
) =>
  createHmac("sha256", secret)
    .update(`${page.id}:${page.passcodeHash ?? ""}`)
    .digest("base64url");

type ComponentStatus =
  | "up"
  | "down"
  | "degraded"
  | "maintenance"
  | "pending"
  | "paused";

const OVERALL_ORDER = [
  "outage",
  "degraded",
  "maintenance",
  "operational",
] as const;
const overallFor = (status: ComponentStatus) => {
  if (status === "down") {
    return "outage";
  }
  if (status === "degraded" || status === "maintenance") {
    return status;
  }
  return "operational";
};

const windowState = (startsAt: number, endsAt: number, now: number) => {
  if (now < startsAt) {
    return "upcoming" as const;
  }
  return now < endsAt ? ("active" as const) : ("past" as const);
};

const AUTO_MESSAGES: Record<string, string> = {
  acknowledged: "We are working on it.",
  open: "We detected a problem and are looking into it.",
  resolved: "This incident has been resolved.",
};

export const publicStatus = async (
  db: Db,
  page: PublicPage,
  now = Date.now()
) => {
  const comps = await db
    .select({
      displayName: statusPageComponents.displayName,
      enabled: monitors.enabled,
      groupName: statusPageComponents.groupName,
      monitorId: statusPageComponents.monitorId,
      monitorName: monitors.name,
      status: monitorState.status,
    })
    .from(statusPageComponents)
    .innerJoin(monitors, eq(monitors.id, statusPageComponents.monitorId))
    .leftJoin(monitorState, eq(monitorState.monitorId, monitors.id))
    .where(eq(statusPageComponents.statusPageId, page.id))
    .orderBy(asc(statusPageComponents.position));
  const ids = comps.map((c) => c.monitorId);
  const [strips, allWindows] = await Promise.all([
    dailyStrip(db, ids, HISTORY_DAYS, now),
    orgMaintenance(db, page.organizationId),
  ]);
  // Windows that touch this page; an empty monitor list means the whole workspace.
  const pageWindows = allWindows
    .map((w) => ({
      endsAt: w.endsAt.getTime(),
      id: w.id,
      monitorIds: w.monitorIds.length
        ? w.monitorIds.filter((id) => ids.includes(id))
        : ids,
      repeat: w.repeat,
      startsAt: w.startsAt.getTime(),
      title: w.title,
      wholeOrg: w.monitorIds.length === 0,
    }))
    .filter((w) => w.wholeOrg || w.monitorIds.length > 0);
  const nameOf = new Map(
    comps.map((c) => [c.monitorId, c.displayName ?? c.monitorName])
  );

  const groups: {
    components: {
      days: {
        latencyMs: number | null;
        maintenance: number;
        ts: number;
        uptime: number | null;
      }[];
      name: string;
      status: ComponentStatus;
      uptime: number | null;
    }[];
    name: string;
  }[] = [];
  for (const c of comps) {
    const groupName = c.groupName ?? "";
    let group = groups.find((g) => g.name === groupName);
    if (!group) {
      group = { components: [], name: groupName };
      groups.push(group);
    }
    const strip = strips.get(c.monitorId) ?? [];
    const windows = pageWindows.filter((w) =>
      w.monitorIds.includes(c.monitorId)
    );
    let total = 0;
    let up = 0;
    for (const d of strip) {
      total += d.total;
      up += d.up;
    }
    group.components.push({
      days: strip.map((d) => ({
        latencyMs: d.latencyMs,
        maintenance: maintenanceShare(windows, d.ts),
        ts: d.ts,
        uptime: d.uptime,
      })),
      name: nameOf.get(c.monitorId) ?? "",
      status: c.enabled ? (c.status ?? "pending") : "paused",
      uptime: total ? (up / total) * 100 : null,
    });
  }
  const statuses = new Set(
    groups.flatMap((g) => g.components.map((c) => overallFor(c.status)))
  );
  const overall = OVERALL_ORDER.find((o) => statuses.has(o)) ?? "operational";

  const pageIncidents = await db
    .select()
    .from(incidents)
    .where(
      and(
        or(
          eq(incidents.statusPageId, page.id),
          ids.length > 0 ? inArray(incidents.monitorId, ids) : undefined
        ),
        or(
          ne(incidents.status, "resolved"),
          gte(incidents.startedAt, new Date(now - HISTORY_DAYS * DAY))
        )
      )
    )
    .orderBy(desc(incidents.startedAt))
    .limit(50);
  const updates = pageIncidents.length
    ? await db
        .select()
        .from(incidentUpdates)
        .where(
          inArray(
            incidentUpdates.incidentId,
            pageIncidents.map((i) => i.id)
          )
        )
        .orderBy(asc(incidentUpdates.createdAt))
    : [];

  const windows = pageWindows
    .map((w) => {
      const { endsAt, startsAt } = windowOccurrence(
        w.startsAt,
        w.endsAt,
        w.repeat,
        now
      );
      return {
        affected: w.monitorIds.map((id) => nameOf.get(id) ?? ""),
        endsAt,
        id: w.id,
        startsAt,
        state: windowState(startsAt, endsAt, now),
        title: w.title,
      };
    })
    .filter(
      (w) =>
        w.startsAt < now + UPCOMING_DAYS * DAY &&
        w.endsAt > now - HISTORY_DAYS * DAY
    );

  return {
    generatedAt: now,
    groups,
    incidents: pageIncidents.map((inc) => ({
      affected: inc.monitorId ? [nameOf.get(inc.monitorId) ?? ""] : [],
      id: inc.id,
      resolvedAt: inc.resolvedAt?.getTime() ?? null,
      startedAt: inc.startedAt.getTime(),
      status: inc.status,
      // Auto incidents carry internal monitor names and raw errors, so the public sees a neutral version.
      title: inc.monitorId
        ? `${nameOf.get(inc.monitorId) ?? "Service"} outage`
        : inc.title,
      updates: updates
        .filter((u) => u.incidentId === inc.id)
        .map((u) => ({
          createdAt: u.createdAt.getTime(),
          message:
            u.source === "auto" ? (AUTO_MESSAGES[u.status] ?? "") : u.message,
          status: u.status,
        })),
    })),
    // Only what is running right now: the shape /api/status has always had.
    maintenance: windows
      .filter((w) => w.state === "active")
      .map(({ endsAt, startsAt, title }) => ({ endsAt, startsAt, title })),
    overall,
    page: {
      accentColor: page.accentColor,
      description: page.description,
      logoUrl: page.logoUrl,
      slug: page.slug,
      title: page.title,
    },
    windows,
  };
};

export type PublicStatus = Awaited<ReturnType<typeof publicStatus>>;
