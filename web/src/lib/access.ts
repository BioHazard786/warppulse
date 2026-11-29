import { createAccessControl } from "better-auth/plugins/access";
import {
  adminAc,
  defaultStatements,
  ownerAc,
} from "better-auth/plugins/organization/access";

export const statements = {
  ...defaultStatements,
  // Agent tokens can run any monitor in the org, so only owners and admins hand them out.
  agent: ["read", "create", "delete"],
  apiKey: ["create", "read", "update", "delete"],
  audit: ["read"],
  channel: ["read", "create", "update", "delete"],
  incident: ["read", "update"],
  maintenance: ["read", "create", "update", "delete"],
  monitor: ["read", "create", "update", "delete"],
  // Host metrics and raw container logs from incident snapshots: staff only, never clients.
  snapshot: ["read"],
  statusPage: ["read", "create", "update", "delete"],
} as const;

export const ac = createAccessControl(statements);

const manageAll = {
  agent: ["read"],
  snapshot: ["read"],
  audit: ["read"],
  channel: ["read", "create", "update", "delete"],
  incident: ["read", "update"],
  maintenance: ["read", "create", "update", "delete"],
  monitor: ["read", "create", "update", "delete"],
  statusPage: ["read", "create", "update", "delete"],
} as const;

const readOnly = {
  incident: ["read"],
  maintenance: ["read"],
  monitor: ["read"],
  statusPage: ["read"],
} as const;

export const roles = {
  admin: ac.newRole({
    ...adminAc.statements,
    ...manageAll,
    agent: ["read", "create", "delete"],
    apiKey: ["create", "read", "update", "delete"],
  }),
  // A client sees its own uptime but never the agency's channel secrets or audit trail.
  client: ac.newRole({ ...readOnly }),
  editor: ac.newRole({ ...manageAll, audit: [] }),
  owner: ac.newRole({
    ...ownerAc.statements,
    ...manageAll,
    agent: ["read", "create", "delete"],
    apiKey: ["create", "read", "update", "delete"],
  }),
  viewer: ac.newRole({
    ...readOnly,
    agent: ["read"],
    snapshot: ["read"],
    audit: ["read"],
    channel: ["read"],
  }),
};

export type OrgRole = keyof typeof roles;

export const ORG_ROLES = [
  "owner",
  "admin",
  "editor",
  "viewer",
  "client",
] as const satisfies readonly OrgRole[];

export type Permissions = {
  [K in keyof typeof statements]?: (typeof statements)[K][number][];
};

const isOrgRole = (name: string): name is OrgRole => name in roles;

/** Better Auth stores multi-role members as "a,b"; any role granting the permission wins. */
export const can = (memberRole: string, permissions: Permissions): boolean =>
  memberRole
    .split(",")
    .map((r) => r.trim())
    .filter(isOrgRole)
    .some((r) => roles[r].authorize(permissions).success);
