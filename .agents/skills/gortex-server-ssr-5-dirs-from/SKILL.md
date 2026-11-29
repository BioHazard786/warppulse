---
name: gortex-server-ssr-5-dirs-from
description: "Work in the server/_ssr +5 dirs · from area — 248 symbols across 17 files (65% cohesion)"
---

# server/_ssr +5 dirs · from

248 symbols | 17 files | 65% cohesion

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
- `web/.output/server/_libs/d3-scale+[...].mjs`
- `web/.output/server/_libs/recharts+[...].mjs`
- `web/.output/server/_libs/tanstack__query-core.mjs`
- `web/.output/server/_ssr/auth-client-Ca-c76AN.mjs`
- `web/.output/server/_ssr/login-kBLD0Bjv.mjs`
- `web/.output/server/_ssr/router-CtpVj9CO.mjs`
- `web/.output/server/_ssr/session-CjZ-cOof.mjs`
- `web/.output/server/_ssr/ssr.mjs`

## Key Files

| File | Symbols |
|------|---------|
| `` | isFinite, stringify, catch, toFixed, from, ... |
| `web/.output/server/_libs/@base-ui/react+[...].mjs` | getClientRects, computedPositionReference.getClientRects, walk |
| `web/.output/server/_libs/@better-auth/api-key+[...].mjs` | generateId, string$1, setApiKey, getApiKey, atitle, ... |
| `web/.output/server/_libs/@better-auth/core+[...].mjs` | validateAuthorizationCode, getUserInfo, defaultValue, createAuthorizationURL, getOAuth2Tokens, ... |
| `web/.output/server/_libs/@better-auth/drizzle-adapter+[...].mjs` | getAffectedRowCount, getSchema, consumeOne, mutateInTransaction, delete, ... |
| `web/.output/server/_libs/@better-auth/kysely-adapter+[...].mjs` | printBackgroundFail, destroy, defaultLogger, getMessage |
| `web/.output/server/_libs/@tanstack/react-router+[...].mjs` | useActionState, useActionState, cancelResponseBody, deserializeTemporal, dispose |
| `web/.output/server/_libs/@tanstack/router-core+[...].mjs` | cancel, cleanupStream |
| `web/.output/server/_libs/better-auth__telemetry.mjs` | track |
| `web/.output/server/_libs/d3-scale+[...].mjs` | identity |
| `web/.output/server/_libs/recharts+[...].mjs` | toFiniteNumber |
| `web/.output/server/_libs/tanstack__query-core.mjs` | dehydratePromise |
| `web/.output/server/_ssr/auth-client-Ca-c76AN.mjs` | onError |
| `web/.output/server/_ssr/login-kBLD0Bjv.mjs` | verify |
| `web/.output/server/_ssr/router-CtpVj9CO.mjs` | handlers.GET |
| `web/.output/server/_ssr/session-CjZ-cOof.mjs` | validateURL, deleteExpiredRows, createVerificationValue, validatePassword, defaultKeyHasher$1, ... |
| `web/.output/server/_ssr/ssr.mjs` | createCachedBaseManifestLoader |

## Connected Communities

- **server/_libs +6 dirs · set** (48 cross-edges)
- **_libs/@better-auth +3 dirs · getCurrentAdapter** (29 cross-edges)
- **server/_ssr +3 dirs** (26 cross-edges)
- **.output/server · get** (24 cross-edges)
- **server/_libs +6 dirs · defineProperty** (20 cross-edges)
- **server/_libs +6 dirs · slice** (16 cross-edges)
- **.output/server · set** (10 cross-edges)
- **_libs/@better-auth +3 dirs · encode** (9 cross-edges)
- **_libs/@better-auth · convertWhereClause** (9 cross-edges)
- **_libs/@better-auth +6 dirs** (8 cross-edges)
- **server/_libs +7 dirs** (8 cross-edges)
- **_libs/@better-auth +1 dirs** (7 cross-edges)
- **.output/server · setCookieCache** (7 cross-edges)
- **server/_ssr +5 dirs · toLowerCase** (7 cross-edges)
- **server/_libs +5 dirs · FloatingFocusManager** (7 cross-edges)
- **_libs/@better-auth +3 dirs · createAuthContext** (6 cross-edges)
- **.output/server · withSpan** (6 cross-edges)
- **_libs/@better-auth · getUserInfo** (6 cross-edges)
- **server/_libs +4 dirs · max** (6 cross-edges)
- **.output/server · map** (4 cross-edges)
- **server/_libs +5 dirs · includes** (4 cross-edges)
- **_libs/@better-auth · check** (4 cross-edges)
- **server/_libs +4 dirs · charCodeAt** (4 cross-edges)
- **_libs/@better-auth · expr** (3 cross-edges)
- **.output/server · applyHeaderState** (2 cross-edges)
- **_libs/@tanstack · createWorkInProgressHook** (2 cross-edges)
- **server/_ssr · handlers.GET** (2 cross-edges)
- **_libs/@better-auth · snapshotChecks** (2 cross-edges)
- **.output/server · max** (2 cross-edges)
- **server/_ssr +4 dirs · navigate** (1 cross-edges)
- **.output/server · getSessionAtom** (1 cross-edges)
- **.output/server · defaultValue** (1 cross-edges)
- **.output/server · createFileRoute** (1 cross-edges)
- **server/_libs +5 dirs · assign** (1 cross-edges)
- **server/_libs · createTelemetry** (1 cross-edges)
- **. +2 dirs · serialize$1** (1 cross-edges)
- **_libs/@better-auth · validateAuthorizationCode** (1 cross-edges)
- **_libs/@better-auth · validate** (1 cross-edges)
- **server/_libs · finalize** (1 cross-edges)
- **.output/server · mirrorShape** (1 cross-edges)
- **_libs/@better-auth · normalizeActionRequest** (1 cross-edges)
- **_libs/@better-auth · handler** (1 cross-edges)
- **_libs/@tanstack · deserialize$1** (1 cross-edges)
- **server/_libs · is** (1 cross-edges)
- **.output/server · toZodSchema** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-44")
explore(operation:"context", task:"understand server/_ssr +5 dirs · from", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
