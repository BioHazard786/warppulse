import {
  IconActivityHeartbeat,
  IconAlertTriangle,
  IconBell,
  IconHistory,
  IconKey,
  IconReportAnalytics,
  IconServer2,
  IconTool,
  IconUsers,
  IconWorld,
} from "@tabler/icons-react";

import { can } from "@/lib/access";

// Shared by the sidebar and the command menu. `keys` is a G-prefixed sequence, e.g. G then M.
export const NAV = [
  {
    group: "Watch",
    tint: "text-chart-1",
    items: [
      { icon: IconActivityHeartbeat, key: "M", label: "Monitors", to: "/" },
      {
        icon: IconAlertTriangle,
        key: "I",
        label: "Incidents",
        to: "/incidents",
      },
      { icon: IconWorld, key: "S", label: "Status pages", to: "/status-pages" },
      { icon: IconTool, key: "W", label: "Maintenance", to: "/maintenance" },
      { icon: IconReportAnalytics, key: "R", label: "Reports", to: "/reports" },
    ],
  },
  {
    group: "Alerting",
    tint: "text-chart-2",
    items: [
      {
        icon: IconBell,
        key: "C",
        label: "Channels",
        perm: "channel",
        to: "/channels",
      },
      {
        icon: IconServer2,
        key: "A",
        label: "Agents",
        perm: "agent",
        to: "/agents",
      },
    ],
  },
  {
    group: "Workspace",
    tint: "text-chart-3",
    items: [
      { icon: IconUsers, key: "U", label: "Members", to: "/members" },
      {
        icon: IconKey,
        key: "K",
        label: "API keys",
        perm: "apiKey",
        to: "/api-keys",
      },
      {
        icon: IconHistory,
        key: "L",
        label: "Audit log",
        perm: "audit",
        to: "/audit",
      },
    ],
  },
] as const;

export type NavItem = (typeof NAV)[number]["items"][number];

/** Groups with only the items this role may read; empty groups are dropped. */
export const visibleNav = (role: string | undefined) =>
  NAV.map((g) => ({
    group: g.group,
    tint: g.tint,
    items: g.items.filter(
      (n) => !("perm" in n) || (role && can(role, { [n.perm]: ["read"] }))
    ),
  })).filter((g) => g.items.length > 0);
