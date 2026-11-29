---
name: gortex-server-libs-3-dirs-push
description: "Work in the server/_libs +3 dirs · push area — 277 symbols across 16 files (81% cohesion)"
---

# server/_libs +3 dirs · push

277 symbols | 16 files | 81% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs`
- `web/.output/server/_libs/@tanstack/react-router-ssr-query+[...].mjs`
- `web/.output/server/_libs/@tanstack/router-core+[...].mjs`
- `web/.output/server/_libs/better-auth__utils.mjs`
- `web/.output/server/_libs/d3-scale+[...].mjs`
- `web/.output/server/_libs/decimal.js-light.mjs`
- `web/.output/server/_libs/drizzle-orm.mjs`
- `web/.output/server/_libs/h3+rou3+srvx.mjs`
- `web/.output/server/_libs/sonner.mjs`
- `web/.output/server/_libs/tanstack__history.mjs`
- `web/.output/server/_libs/tanstack__query-core.mjs`
- `web/.output/server/_ssr/router-CtpVj9CO.mjs`
- `web/.output/server/_ssr/session-CjZ-cOof.mjs`
- `web/.output/server/_ssr/ssr.mjs`
- `web/.output/server/_ssr/status-page-form-DE6Z1977.mjs`

## Key Files

| File | Symbols |
|------|---------|
| `` | splice |
| `web/.output/server/_libs/@tanstack/react-router+[...].mjs` | getScriptPreloadAttrs, scriptReplacer, createInlineCssPlaceholderAsset, flushSegment, escapeAttribute, ... |
| `web/.output/server/_libs/@tanstack/react-router-ssr-query+[...].mjs` | flushPendingQueries, teardown, finishRendering, setupCoreRouterSsrQueryIntegration, finalizeQueryStream |
| `web/.output/server/_libs/@tanstack/router-core+[...].mjs` | hasRouteAssets, serverSsr.setRenderFinished, manifest, dispose.onError, serverSsr.onRenderFinished, ... |
| `web/.output/server/_libs/better-auth__utils.mjs` | hashPassword, url, generateQRCode |
| `web/.output/server/_libs/d3-scale+[...].mjs` | requote |
| `web/.output/server/_libs/decimal.js-light.mjs` | toString, add, getZeroString |
| `web/.output/server/_libs/drizzle-orm.mjs` | migrate, readMigrationFiles |
| `web/.output/server/_libs/h3+rou3+srvx.mjs` | prepareResponseBody, sanitizeStatusMessage, decodePathname |
| `web/.output/server/_libs/sonner.mjs` | onPointerUp |
| `web/.output/server/_libs/tanstack__history.mjs` | replace, assignKeyAndIndex |
| `web/.output/server/_libs/tanstack__query-core.mjs` | dehydrateQuery |
| `web/.output/server/_ssr/router-CtpVj9CO.mjs` | Route$36.beforeLoad, Route$35.beforeLoad, Route$34.beforeLoad |
| `web/.output/server/_ssr/session-CjZ-cOof.mjs` | hasPendingSetCookie, removeSetCookieEntries, sanitize |
| `web/.output/server/_ssr/ssr.mjs` | collectDynamic, collectStaticHintsFromManifest, createServerFn, res.validator, res.middleware, ... |
| `web/.output/server/_ssr/status-page-form-DE6Z1977.mjs` | move, children.onClick, children.onClick |

## Entry Points

- `web/.output/server/_libs/@tanstack/react-router+[...].mjs::pushStartInstance_L13819`
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs::flushCompletedQueues_L16986`
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs::pushStartInstance`
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs::pushAttribute_L13539`
- `web/.output/server/_libs/@tanstack/router-core+[...].mjs::serverSsr.dehydrate@981`

## Connected Communities

- **server/_libs +6 dirs · defineProperty** (58 cross-edges)
- **server/_libs +6 dirs · slice** (29 cross-edges)
- **_libs/@tanstack +1 dirs** (19 cross-edges)
- **server/_ssr +5 dirs · toLowerCase** (17 cross-edges)
- **server/_ssr +5 dirs · from** (16 cross-edges)
- **server/_libs +4 dirs · get** (15 cross-edges)
- **server/_libs +6 dirs · set** (14 cross-edges)
- **.output/server · performWork** (11 cross-edges)
- **server/_libs +4 dirs · max** (9 cross-edges)
- **.output/server · map** (8 cross-edges)
- **_libs/@better-auth +6 dirs** (7 cross-edges)
- **_libs/@tanstack · renderElement** (7 cross-edges)
- **server/_libs +5 dirs · includes** (7 cross-edges)
- **.output/server · startRequestResolver** (4 cross-edges)
- **server/_libs +7 dirs** (4 cross-edges)
- **_libs/@tanstack · parse** (2 cross-edges)
- **.output/server · get** (2 cross-edges)
- **server/_libs +4 dirs · charCodeAt** (2 cross-edges)
- **server/_libs · useIsoLayoutEffect** (2 cross-edges)
- **. +3 dirs · executeServerLane** (2 cross-edges)
- **. +2 dirs · serialize$1** (1 cross-edges)
- **_libs/@tanstack · createPlugin** (1 cross-edges)
- **.output/server · close** (1 cross-edges)
- **_libs/@base-ui · useAnchorPositioningWithHook** (1 cross-edges)
- **server/_libs · tryNavigation** (1 cross-edges)
- **_libs/@tanstack · getServerLinkProps** (1 cross-edges)
- **server/_libs · chachaCore** (1 cross-edges)
- **server/_libs · base32.decode** (1 cross-edges)
- **_libs/@tanstack · abort** (1 cross-edges)
- **server/_libs · trySubscribe** (1 cross-edges)
- **.output/server · callNextMiddleware** (1 cross-edges)
- **_libs/@tanstack · deserialize$1** (1 cross-edges)
- **server/_libs · getProjectId** (1 cross-edges)
- **_libs/@tanstack · popToNearestCommonAncestor** (1 cross-edges)
- **_libs/@better-auth +3 dirs · encode** (1 cross-edges)
- **server/_libs +5 dirs · getPrototypeOf** (1 cross-edges)
- **.output/server · onDone** (1 cross-edges)
- **_libs/@tanstack · select** (1 cross-edges)
- **.output/server · applyHeaderState** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-127")
explore(operation:"context", task:"understand server/_libs +3 dirs · push", format:"gcx")
relations(operation:"usages", target:{symbol:"web/.output/server/_libs/@tanstack/react-router+[...].mjs::pushStartInstance_L13819"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
