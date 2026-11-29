---
name: gortex-libs-better-auth-3-dirs-getcurrentadapter
description: "Work in the _libs/@better-auth +3 dirs · getCurrentAdapter area — 140 symbols across 9 files (68% cohesion)"
---

# _libs/@better-auth +3 dirs · getCurrentAdapter

140 symbols | 9 files | 68% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/.output/server/_libs/@better-auth/api-key+[...].mjs`
- `web/.output/server/_libs/@better-auth/core+[...].mjs`
- `web/.output/server/_libs/@better-auth/drizzle-adapter+[...].mjs`
- `web/.output/server/_libs/drizzle-orm.mjs`
- `web/.output/server/_libs/recharts+[...].mjs`
- `web/.output/server/_ssr/auth-client-Ca-c76AN.mjs`
- `web/.output/server/_ssr/session-CjZ-cOof.mjs`
- `web/.output/server/_ssr/status-page-form-DE6Z1977.mjs`

## Key Files

| File | Symbols |
|------|---------|
| `` | reduce |
| `web/.output/server/_libs/@better-auth/api-key+[...].mjs` | parseUserOutput, filterOutputFields, parseSessionOutput |
| `web/.output/server/_libs/@better-auth/core+[...].mjs` | getCurrentAdapter, runWithTransaction |
| `web/.output/server/_libs/@better-auth/drizzle-adapter+[...].mjs` | getJoinRelationKey, deleteMany, findMany, buildRelationKeysByModel, raw, ... |
| `web/.output/server/_libs/drizzle-orm.mjs` | one |
| `web/.output/server/_libs/recharts+[...].mjs` | getPercentValue, selectAllYAxes, isPercent, getBarPositions, selectAllXAxes, ... |
| `web/.output/server/_ssr/auth-client-Ca-c76AN.mjs` | $fetch.jsonParser |
| `web/.output/server/_ssr/session-CjZ-cOof.mjs` | deleteMember, getOrganization, findAccountByUserId, setActiveOrganization, findPendingInvitations, ... |
| `web/.output/server/_ssr/status-page-form-DE6Z1977.mjs` | children.onChange, children.onChange, update |

## Connected Communities

- **server/_ssr +5 dirs · from** (41 cross-edges)
- **server/_libs +6 dirs · set** (22 cross-edges)
- **.output/server · withSpan** (10 cross-edges)
- **.output/server · get** (8 cross-edges)
- **server/_libs +6 dirs · defineProperty** (8 cross-edges)
- **server/_ssr +5 dirs · toLowerCase** (8 cross-edges)
- **_libs/@better-auth · expr** (6 cross-edges)
- **.output/server · map** (6 cross-edges)
- **server/_ssr +1 dirs · unwrap** (4 cross-edges)
- **server/_libs +4 dirs · max** (4 cross-edges)
- **_libs/@better-auth · convertWhereClause** (4 cross-edges)
- **.output/server · set** (4 cross-edges)
- **_libs/@better-auth +1 dirs** (3 cross-edges)
- **server/_ssr +3 dirs** (2 cross-edges)
- **server/_libs +6 dirs · slice** (2 cross-edges)
- **_libs/@better-auth +3 dirs · encode** (2 cross-edges)
- **_libs/@better-auth +6 dirs** (2 cross-edges)
- **.output/server · setCookieCache** (1 cross-edges)
- **server/_libs +5 dirs · FloatingFocusManager** (1 cross-edges)
- **server/_libs +3 dirs · push** (1 cross-edges)
- **server/_libs +5 dirs · includes** (1 cross-edges)
- **server/_ssr +1 dirs · accept** (1 cross-edges)
- **server/_libs +4 dirs · get** (1 cross-edges)
- **.output/server · max** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-221")
explore(operation:"context", task:"understand _libs/@better-auth +3 dirs · getCurrentAdapter", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
