---
name: gortex-server-libs-6-dirs-set
description: "Work in the server/_libs +6 dirs · set area — 231 symbols across 15 files (61% cohesion)"
---

# server/_libs +6 dirs · set

231 symbols | 15 files | 61% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/.output/server/_libs/@base-ui/react+[...].mjs`
- `web/.output/server/_libs/@better-auth/api-key+[...].mjs`
- `web/.output/server/_libs/@better-auth/core+[...].mjs`
- `web/.output/server/_libs/@better-auth/drizzle-adapter+[...].mjs`
- `web/.output/server/_libs/@better-auth/kysely-adapter+[...].mjs`
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs`
- `web/.output/server/_libs/@tanstack/router-core+[...].mjs`
- `web/.output/server/_libs/better-auth__telemetry.mjs`
- `web/.output/server/_libs/d3-format.mjs`
- `web/.output/server/_libs/drizzle-orm.mjs`
- `web/.output/server/_libs/es-toolkit.mjs`
- `web/.output/server/_libs/recharts+[...].mjs`
- `web/.output/server/_ssr/session-CjZ-cOof.mjs`
- `web/.output/server/index.mjs`

## Key Files

| File | Symbols |
|------|---------|
| `` | isArray, values, map, debug, entries, ... |
| `web/.output/server/_libs/@base-ui/react+[...].mjs` | didChangeN |
| `web/.output/server/_libs/@better-auth/api-key+[...].mjs` | get, makeURI, get, handleIntersectionResults, compactTypeUnion, ... |
| `web/.output/server/_libs/@better-auth/core+[...].mjs` | createAuthorizationURL, createAuthorizationURL, formUrlEncode, detectContentType, authorizationCodeRequest, ... |
| `web/.output/server/_libs/@better-auth/drizzle-adapter+[...].mjs` | getTableColumns, introspectDrizzleSchema, findDrizzleSchemaProblems, getOneToOneRelationKey |
| `web/.output/server/_libs/@better-auth/kysely-adapter+[...].mjs` | toPhysicalSchema, parseColumnNamesAndIndexes, findSchemaProblems, getMetadata, getMssqlSchema, ... |
| `web/.output/server/_libs/@tanstack/react-router+[...].mjs` | safelyEmitEarlyPreloads, runRouteLifecycle, needsInheritedParams |
| `web/.output/server/_libs/@tanstack/router-core+[...].mjs` | toHeadersInstance |
| `web/.output/server/_libs/better-auth__telemetry.mjs` | hasAny, getVendor |
| `web/.output/server/_libs/d3-format.mjs` | identity |
| `web/.output/server/_libs/drizzle-orm.mjs` | primaryKey, insert |
| `web/.output/server/_libs/es-toolkit.mjs` | getValueByNestedPath, isKey, orderBy, compareValues, isLength, ... |
| `web/.output/server/_libs/recharts+[...].mjs` | emptyArraysAreEqualCheck |
| `web/.output/server/_ssr/session-CjZ-cOof.mjs` | hasStaticColumnDefault, escapeRegExpChar, hasPluginFn, getConfiguredRateLimitWindows, getReferencePath, ... |
| `web/.output/server/index.mjs` | headersRouteRule |

## Entry Points

- `web/.output/server/_ssr/session-CjZ-cOof.mjs::getMigrations`

## Connected Communities

- **server/_libs +6 dirs · defineProperty** (35 cross-edges)
- **server/_ssr +5 dirs · from** (25 cross-edges)
- **_libs/@better-auth +6 dirs** (20 cross-edges)
- **server/_libs +6 dirs · slice** (10 cross-edges)
- **.output/server · get** (10 cross-edges)
- **server/_libs +4 dirs · get** (9 cross-edges)
- **_libs/@better-auth · convertWhereClause** (8 cross-edges)
- **server/_libs +5 dirs · FloatingFocusManager** (8 cross-edges)
- **server/_ssr +5 dirs · toLowerCase** (8 cross-edges)
- **.output/server · set** (8 cross-edges)
- **.output/server · map** (7 cross-edges)
- **server/_libs +5 dirs · includes** (7 cross-edges)
- **_libs/@better-auth +3 dirs · createAuthContext** (6 cross-edges)
- **_libs/@better-auth +1 dirs** (5 cross-edges)
- **_libs/@better-auth · expr** (4 cross-edges)
- **server/_libs +4 dirs · max** (3 cross-edges)
- **_libs/@better-auth · createQueryId** (3 cross-edges)
- **server/_ssr +3 dirs** (3 cross-edges)
- **server/_ssr · getDatabaseIndexMap** (2 cross-edges)
- **. +3 dirs · executeServerLane** (2 cross-edges)
- **_libs/@better-auth +3 dirs · encode** (2 cross-edges)
- **server/_libs +3 dirs · push** (2 cross-edges)
- **server/_libs +7 dirs** (2 cross-edges)
- **server/_libs +5 dirs · assign** (2 cross-edges)
- **_libs/@tanstack · renderElement** (2 cross-edges)
- **_libs/@better-auth · getUserInfo** (2 cross-edges)
- **.output/server · mirrorShape** (1 cross-edges)
- **server/_libs · is** (1 cross-edges)
- **_libs/@better-auth · check** (1 cross-edges)
- **.output/server · performWork** (1 cross-edges)
- **. +2 dirs · serialize$1** (1 cross-edges)
- **_libs/@better-auth · handler** (1 cross-edges)
- **.output/server · withSpan** (1 cross-edges)
- **_libs/@better-auth +3 dirs · getCurrentAdapter** (1 cross-edges)
- **.output/server · getSQL** (1 cross-edges)
- **_libs/@better-auth · QueryNode.is** (1 cross-edges)
- **.output/server · getAdapter** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-80")
explore(operation:"context", task:"understand server/_libs +6 dirs · set", format:"gcx")
relations(operation:"usages", target:{symbol:"web/.output/server/_ssr/session-CjZ-cOof.mjs::getMigrations"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
