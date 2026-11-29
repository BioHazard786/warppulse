---
name: gortex-server-domain-8-dirs
description: "Work in the server/domain +8 dirs area — 680 symbols across 40 files (94% cohesion)"
---

# server/domain +8 dirs

680 symbols | 40 files | 94% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/src/db/client.ts`
- `web/src/db/schema.ts`
- `web/src/lib/access.ts`
- `web/src/lib/auth-factory.ts`
- `web/src/lib/format.ts`
- `web/src/lib/monitor-schema.ts`
- `web/src/lib/secrets.ts`
- `web/src/lib/use-action.ts`
- `web/src/routes/_app/channels.tsx`
- `web/src/routes/_app/incidents.$id.tsx`
- `web/src/routes/_app/incidents.index.tsx`
- `web/src/routes/api/badge.$slug.ts`
- `web/src/routes/api/events.ts`
- `web/src/routes/api/status.$slug.feed.ts`
- `web/src/routes/api/status.$slug.ts`
- `web/src/routes/api/tls-ask.ts`
- `web/src/routes/api/v1/monitors.ts`
- `web/src/server/domain/actor.ts`
- `web/src/server/domain/agents.ts`
- `web/src/server/domain/api-keys.ts`
- `web/src/server/domain/audit.ts`
- `web/src/server/domain/channels.ts`
- `web/src/server/domain/config.test.ts`
- `web/src/server/domain/config.ts`
- `web/src/server/domain/incidents.test.ts`
- `web/src/server/domain/incidents.ts`
- `web/src/server/domain/maintenance.ts`
- `web/src/server/domain/membership.ts`
- `web/src/server/domain/monitors.ts`
- `web/src/server/domain/sla.ts`
- `web/src/server/domain/stats.test.ts`
- `web/src/server/domain/stats.ts`
- `web/src/server/domain/status-pages.test.ts`
- `web/src/server/domain/status-pages.ts`
- `web/src/server/domain/subscribers.ts`
- `web/src/server/functions/public.ts`
- `web/src/server/rate-limit.test.ts`
- `web/src/server/rate-limit.ts`
- `web/src/server/session.ts`

## Key Files

| File | Symbols |
|------|---------|
| `` | keys, size, some, from, assign, ... |
| `web/src/db/client.ts` | Db |
| `web/src/db/schema.ts` | Json, JsonObject, createdAt, orgId, id |
| `web/src/lib/access.ts` | isOrgRole, memberRole, name, Permissions, can, ... |
| `web/src/lib/auth-factory.ts` | Auth, plugins.sendInvitationEmail |
| `web/src/lib/format.ts` | text, parseTags |
| `web/src/lib/monitor-schema.ts` | MonitorData |
| `web/src/lib/secrets.ts` | nonce, fromB64Url, keyText, version, bytes, ... |
| `web/src/lib/use-action.ts` | run, error, action, messageOf, message |
| `web/src/routes/_app/channels.tsx` | submit, secret, hasSecret, config, e, ... |
| `web/src/routes/_app/incidents.$id.tsx` | post.onSuccess, refresh |
| `web/src/routes/_app/incidents.index.tsx` | Route.loaderDeps |
| `web/src/routes/api/badge.$slug.ts` | handlers.GET, page, overall |
| `web/src/routes/api/events.ts` | upstream, session, handlers.GET, actor |
| `web/src/routes/api/status.$slug.feed.ts` | status, handlers.GET, xml, page |
| `web/src/routes/api/status.$slug.ts` | handlers.GET, page |
| `web/src/routes/api/tls-ask.ts` | handlers.GET, ok, domain |
| `web/src/routes/api/v1/monitors.ts` | handlers.GET |
| `web/src/server/domain/actor.ts` | message, Actor, constructor, ForbiddenError, NotFoundError, ... |
| `web/src/server/domain/agents.ts` | db, monitorAgentIds, row, now, db, ... |
| `web/src/server/domain/api-keys.ts` | id, actor, created, actor, raw, ... |
| `web/src/server/domain/audit.ts` | actor, recordAudit, actor, meta, db, ... |
| `web/src/server/domain/channels.ts` | deleteChannel, actor, row, secret, findOwned, ... |
| `web/src/server/domain/config.test.ts` | db, setup, owner |
| `web/src/server/domain/config.ts` | Existing, plan, d, refs, same, ... |
| `web/src/server/domain/incidents.test.ts` | openIncident, actor, db, row, monitorId |
| `web/src/server/domain/incidents.ts` | inc, page, row, id, message, ... |
| `web/src/server/domain/maintenance.ts` | input, createMaintenance, period, owned, windowActive, ... |
| `web/src/server/domain/membership.ts` | userId, resolveActor, db, organizations, current, ... |
| `web/src/server/domain/monitors.ts` | data, nextSecret, values, newPushToken, current, ... |
| `web/src/server/domain/sla.ts` | rows, round2, monthIndex, monthIndex, ids, ... |
| `web/src/server/domain/stats.test.ts` | latencyMs, location, latencyMs, seed, ok, ... |
| `web/src/server/domain/stats.ts` | rows, totals, bucket, perBucket, monitorId, ... |
| `web/src/server/domain/status-pages.test.ts` | actor, db, monitor, name |
| `web/src/server/domain/status-pages.ts` | findPublicPage, row, db, row, row, ... |
| `web/src/server/domain/subscribers.ts` | link, data, input, rows, confirmMail, ... |
| `web/src/server/functions/public.ts` | lookup, slug |
| `web/src/server/rate-limit.test.ts` | limit.now |
| `web/src/server/rate-limit.ts` | hits, createRateLimiter |
| `web/src/server/session.ts` | session, u, organizations, actor, getSessionContext |

## Connected Communities

- **. +1 dirs · atomFeed** (3 cross-edges)
- **server/domain +2 dirs** (2 cross-edges)
- **server · runMonitorNow** (2 cross-edges)
- **api/v1 +4 dirs** (1 cross-edges)
- **. +2 dirs · submit** (1 cross-edges)
- **server/_ssr +9 dirs** (1 cross-edges)
- **server · badgeSvg** (1 cross-edges)
- **routes/_app +11 dirs** (1 cross-edges)
- **. +3 dirs · slugify** (1 cross-edges)
- **server/domain · digest** (1 cross-edges)
- **. +3 dirs · createTestDb** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-325")
explore(operation:"context", task:"understand server/domain +8 dirs", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
