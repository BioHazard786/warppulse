import { queryOptions } from "@tanstack/react-query";

import {
  slaReportFn,
  listAuditFn,
  getStatusPageFn,
  listMaintenanceFn,
  listStatusPagesFn,
} from "@/server/functions/admin";
import { agentSnapshotFn, listAgentsFn } from "@/server/functions/agents";
import { listApiKeysFn } from "@/server/functions/api-keys";
import {
  channelDeliveriesFn,
  listChannelsFn,
} from "@/server/functions/channels";
import { getIncidentFn, listIncidentsFn } from "@/server/functions/incidents";
import {
  getMonitorFn,
  listMonitorsFn,
  locationSeriesFn,
  monitorSeriesFn,
} from "@/server/functions/monitors";
import {
  getSessionFn,
  listPasskeysFn,
  listSessionsFn,
} from "@/server/functions/session";

export type Range = "24h" | "7d" | "30d" | "90d";
export type IncidentFilter = "active" | "resolved" | "all";

export const sessionQuery = queryOptions({
  queryFn: () => getSessionFn(),
  queryKey: ["session"],
});

export const passkeysQuery = queryOptions({
  queryFn: () => listPasskeysFn(),
  queryKey: ["passkeys"],
});

export const sessionsQuery = queryOptions({
  queryFn: () => listSessionsFn(),
  queryKey: ["sessions"],
});

export const monitorsQuery = queryOptions({
  queryFn: () => listMonitorsFn(),
  queryKey: ["monitors"],
});

export const monitorQuery = (id: string) =>
  queryOptions({
    queryFn: () => getMonitorFn({ data: { id } }),
    queryKey: ["monitor", id],
  });

export const seriesQuery = (id: string, range: Range) =>
  queryOptions({
    queryFn: () => monitorSeriesFn({ data: { id, range } }),
    queryKey: ["series", id, range],
  });

export const locationSeriesQuery = (id: string, range: Range) =>
  queryOptions({
    queryFn: () => locationSeriesFn({ data: { id, range } }),
    queryKey: ["series", id, range, "locations"],
  });

export const incidentsQuery = (filter: IncidentFilter) =>
  queryOptions({
    queryFn: () => listIncidentsFn({ data: { filter } }),
    queryKey: ["incidents", filter],
  });

export const incidentQuery = (id: string) =>
  queryOptions({
    queryFn: () => getIncidentFn({ data: { id } }),
    queryKey: ["incident", id],
  });

export const apiKeysQuery = queryOptions({
  queryFn: () => listApiKeysFn(),
  queryKey: ["api-keys"],
});

export const slaQuery = (month: string) =>
  queryOptions({
    queryFn: () => slaReportFn({ data: { month } }),
    queryKey: ["sla", month],
  });

export const agentsQuery = queryOptions({
  queryFn: () => listAgentsFn(),
  queryKey: ["agents"],
});

export const agentSnapshotQuery = (id: string) =>
  queryOptions({
    queryFn: () => agentSnapshotFn({ data: { id } }),
    queryKey: ["agent-snapshot", id],
    refetchInterval: 10_000,
    retry: false,
  });

export const channelsQuery = queryOptions({
  queryFn: () => listChannelsFn(),
  queryKey: ["channels"],
});

export const deliveriesQuery = (id: string) =>
  queryOptions({
    queryFn: () => channelDeliveriesFn({ data: { id } }),
    queryKey: ["deliveries", id],
  });

export const statusPagesQuery = queryOptions({
  queryFn: () => listStatusPagesFn(),
  queryKey: ["statusPages"],
});

export const statusPageQuery = (id: string) =>
  queryOptions({
    queryFn: () => getStatusPageFn({ data: { id } }),
    queryKey: ["statusPage", id],
  });

export const maintenanceQuery = queryOptions({
  queryFn: () => listMaintenanceFn(),
  queryKey: ["maintenance"],
});

export const auditQuery = queryOptions({
  queryFn: () => listAuditFn(),
  queryKey: ["audit"],
});
