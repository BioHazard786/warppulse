---
name: gortex-routes-app-11-dirs
description: "Work in the routes/_app +11 dirs area — 292 symbols across 44 files (84% cohesion)"
---

# routes/_app +11 dirs

292 symbols | 44 files | 84% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/.output/server/_app-Bd-tNJak.mjs`
- `web/.output/server/_libs/@base-ui/react+[...].mjs`
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs`
- `web/.output/server/_libs/cn.mjs`
- `web/.output/server/_libs/tanstack__query-core.mjs`
- `web/.output/server/_libs/tanstack__react-query.mjs`
- `web/.output/server/_ssr/alert-BBm98Dhi.mjs`
- `web/.output/server/_ssr/badge-CWA8H4eM.mjs`
- `web/.output/server/_ssr/button-Binjy7e0.mjs`
- `web/.output/server/_ssr/card-BPRRTrs-.mjs`
- `web/.output/server/_ssr/chart-BAoQqBi6.mjs`
- `web/.output/server/_ssr/simple-select-DNMWaPSc.mjs`
- `web/.output/server/_ssr/status-DIf5i38E.mjs`
- `web/.output/server/_ssr/tabs-DrfG-w0r.mjs`
- `web/src/components/auth-card.tsx`
- `web/src/components/monitor-charts.tsx`
- `web/src/components/public-status.tsx`
- `web/src/components/simple-select.tsx`
- `web/src/components/status.tsx`
- `web/src/components/ui/badge.tsx`
- `web/src/components/when.tsx`
- `web/src/lib/access.ts`
- `web/src/lib/format.ts`
- `web/src/lib/monitor-schema.ts`
- `web/src/lib/queries.ts`
- `web/src/lib/use-actor.ts`
- `web/src/routes/_app.tsx`
- `web/src/routes/_app/agents.tsx`
- `web/src/routes/_app/api-keys.tsx`
- `web/src/routes/_app/channels.tsx`
- `web/src/routes/_app/import.tsx`
- `web/src/routes/_app/incidents.$id.tsx`
- `web/src/routes/_app/incidents.index.tsx`
- `web/src/routes/_app/maintenance.tsx`
- `web/src/routes/_app/members.tsx`
- `web/src/routes/_app/monitors.$id.edit.tsx`
- `web/src/routes/_app/monitors.$id.index.tsx`
- `web/src/routes/_app/monitors.new.tsx`
- `web/src/routes/_app/settings.tsx`
- `web/src/routes/_app/status-pages.$id.tsx`
- `web/src/routes/_app/status-pages.index.tsx`
- `web/src/routes/_app/status-pages.new.tsx`
- `web/src/server/functions/monitors.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | toFixed |
| `web/.output/server/_app-Bd-tNJak.mjs` | DropdownMenuLabel, DropdownMenuSeparator, DropdownMenu, DropdownMenuItem, DropdownMenuContent, ... |
| `web/.output/server/_libs/@base-ui/react+[...].mjs` | useRender |
| `web/.output/server/_libs/@tanstack/react-router+[...].mjs` | useHydrated, useNavigate, ClientOnly |
| `web/.output/server/_libs/cn.mjs` | cn |
| `web/.output/server/_libs/tanstack__query-core.mjs` | shouldThrowError |
| `web/.output/server/_libs/tanstack__react-query.mjs` | useIsRestoring, ensureSuspenseTimers, useQueryClient, ensurePreventErrorBoundaryRetry, fetchOptimistic, ... |
| `web/.output/server/_ssr/alert-BBm98Dhi.mjs` | Alert, AlertTitle, AlertDescription, alertVariants |
| `web/.output/server/_ssr/badge-CWA8H4eM.mjs` | badgeVariants, Badge |
| `web/.output/server/_ssr/button-Binjy7e0.mjs` | buttonVariants, Button |
| `web/.output/server/_ssr/card-BPRRTrs-.mjs` | CardTitle, CardHeader, CardContent, CardDescription, Card |
| `web/.output/server/_ssr/chart-BAoQqBi6.mjs` | useChart, getPayloadConfigFromPayload, ChartTooltipContent, ChartLegendContent |
| `web/.output/server/_ssr/simple-select-DNMWaPSc.mjs` | SelectTrigger, SelectContent, SelectScrollDownButton, SelectScrollUpButton, SelectValue, ... |
| `web/.output/server/_ssr/status-DIf5i38E.mjs` | Label |
| `web/.output/server/_ssr/tabs-DrfG-w0r.mjs` | Tabs, tabsListVariants, TabsList, TabsTrigger |
| `web/src/components/auth-card.tsx` | AuthCard |
| `web/src/components/monitor-charts.tsx` | v, withData, rows, isPending, isRange, ... |
| `web/src/components/public-status.tsx` | active, overall, StatusView, PublicStatus, accent, ... |
| `web/src/components/simple-select.tsx` | SimpleSelect |
| `web/src/components/status.tsx` | PageHeader, StatusBadge, EmptyState, StatusDot |
| `web/src/components/ui/badge.tsx` | Badge, badgeVariants |
| `web/src/components/when.tsx` | When, hydrated, date |
| `web/src/lib/access.ts` | OrgRole |
| `web/src/lib/format.ts` | unit, status, ts, statusMeta, relativeTime, ... |
| `web/src/lib/monitor-schema.ts` | type, monitorTarget, c, config |
| `web/src/lib/queries.ts` | seriesQuery, incidentQuery, id, id, deliveriesQuery, ... |
| `web/src/lib/use-actor.ts` | data, useCan |
| `web/src/routes/_app.tsx` | user, organizationId, AppLayout, switchTo, signOut, ... |
| `web/src/routes/_app/agents.tsx` | runCommand, AgentsPage, token, queryClient, remove, ... |
| `web/src/routes/_app/api-keys.tsx` | create, submit, NewKey, data, queryClient, ... |
| `web/src/routes/_app/channels.tsx` | Deliveries, setEditing, data, test, ChannelsPage, ... |
| `web/src/routes/_app/import.tsx` | e, ImportPage, error, run, queryClient, ... |
| `web/src/routes/_app/incidents.$id.tsx` | status, SnapshotCard, submit, Status, message, ... |
| `web/src/routes/_app/incidents.index.tsx` | from, duration, mins, IncidentsPage, navigate, ... |
| `web/src/routes/_app/maintenance.tsx` | allowed, remove, MaintenancePage, data, queryClient |
| `web/src/routes/_app/members.tsx` | setRole, session, canManage, submit, orgId, ... |
| `web/src/routes/_app/monitors.$id.edit.tsx` | queryClient, Route.loader, id, monitor, navigate, ... |
| `web/src/routes/_app/monitors.$id.index.tsx` | managedNote, MonitorPage, allowed, canEdit, toggle, ... |
| `web/src/routes/_app/monitors.new.tsx` | navigate, queryClient, NewMonitorPage, create |
| `web/src/routes/_app/settings.tsx` | SettingsPage, e, confirm, session, code, ... |
| `web/src/routes/_app/status-pages.$id.tsx` | e, submitIncident, queryClient, navigate, remove, ... |
| `web/src/routes/_app/status-pages.index.tsx` | StatusPagesPage, allowed, data |
| `web/src/routes/_app/status-pages.new.tsx` | create, navigate, queryClient, NewStatusPage |
| `web/src/server/functions/monitors.ts` | importKumaFn |

## Entry Points

- `web/src/routes/_app/monitors.$id.index.tsx::MonitorPage`

## Connected Communities

- **server/domain +8 dirs** (10 cross-edges)
- **server/_ssr +9 dirs** (6 cross-edges)
- **routes/_app +3 dirs** (3 cross-edges)
- **_libs/@base-ui +5 dirs** (2 cross-edges)
- **server/_libs +6 dirs · set** (2 cross-edges)
- **server/_libs · trySubscribe** (2 cross-edges)
- **src/lib +2 dirs · formFromMonitor** (2 cross-edges)
- **server/_libs +6 dirs · defineProperty** (2 cross-edges)
- **server/_libs · callback** (2 cross-edges)
- **server/_ssr +4 dirs · navigate** (2 cross-edges)
- **server/_libs · useIsoLayoutEffect** (2 cross-edges)
- **src/lib · toChartRows** (1 cross-edges)
- **server/_ssr +5 dirs · from** (1 cross-edges)
- **routes/_app +2 dirs · error** (1 cross-edges)
- **. +3 dirs · importKuma** (1 cross-edges)
- **server/_libs +4 dirs · get** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-315")
explore(operation:"context", task:"understand routes/_app +11 dirs", format:"gcx")
relations(operation:"usages", target:{symbol:"web/src/routes/_app/monitors.$id.index.tsx::MonitorPage"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
