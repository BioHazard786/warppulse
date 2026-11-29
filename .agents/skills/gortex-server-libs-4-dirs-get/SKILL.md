---
name: gortex-server-libs-4-dirs-get
description: "Work in the server/_libs +4 dirs · get area — 113 symbols across 23 files (64% cohesion)"
---

# server/_libs +4 dirs · get

113 symbols | 23 files | 64% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/.output/server/_libs/@better-auth/core+[...].mjs`
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs`
- `web/.output/server/_libs/better-auth.mjs`
- `web/.output/server/_libs/better-auth__memory-adapter.mjs`
- `web/.output/server/_libs/better-auth__utils.mjs`
- `web/.output/server/_libs/cn.mjs`
- `web/.output/server/_libs/d3-array.mjs`
- `web/.output/server/_libs/d3-color.mjs`
- `web/.output/server/_libs/d3-scale+[...].mjs`
- `web/.output/server/_libs/decimal.js-light.mjs`
- `web/.output/server/_libs/es-toolkit.mjs`
- `web/.output/server/_libs/eventemitter3.mjs`
- `web/.output/server/_libs/h3+rou3+srvx.mjs`
- `web/.output/server/_libs/immer.mjs`
- `web/.output/server/_libs/nanostores.mjs`
- `web/.output/server/_libs/react-redux+[...].mjs`
- `web/.output/server/_libs/recharts+[...].mjs`
- `web/.output/server/_libs/sonner.mjs`
- `web/.output/server/_libs/tanstack__history.mjs`
- `web/.output/server/_libs/tanstack__query-core.mjs`
- `web/.output/server/_libs/uqr.mjs`
- `web/.output/server/index.mjs`

## Key Files

| File | Symbols |
|------|---------|
| `` | unshift |
| `web/.output/server/_libs/@better-auth/core+[...].mjs` | createAdapterFactory |
| `web/.output/server/_libs/@tanstack/react-router+[...].mjs` | defaultErrorHandler, RequestInstance, defaultErrorHandler |
| `web/.output/server/_libs/better-auth.mjs` | getRequestScopedRolesCache |
| `web/.output/server/_libs/better-auth__memory-adapter.mjs` | reserveSerialId, mergeTransactionInto, indexById, config.transaction, buildAdapterFactory, ... |
| `web/.output/server/_libs/better-auth__utils.mjs` | base32Decode, createDecodeMap |
| `web/.output/server/_libs/cn.mjs` | resolveArgs, growTokens, seenBefore, mergeCached, mergeSingleValue, ... |
| `web/.output/server/_libs/d3-array.mjs` | intern_set, intern_delete, intern_get |
| `web/.output/server/_libs/d3-color.mjs` | extend |
| `web/.output/server/_libs/d3-scale+[...].mjs` | parseShortWeekday, parseShortMonth, parsePeriod, parseWeekday, parseMonth |
| `web/.output/server/_libs/decimal.js-light.mjs` | multiplyInteger |
| `web/.output/server/_libs/es-toolkit.mjs` | toKey, baseToString, normalizeZero, toString, uniqBy$1, ... |
| `web/.output/server/_libs/eventemitter3.mjs` | eventNames |
| `web/.output/server/_libs/h3+rou3+srvx.mjs` | applyTrustedProxy, toRequest, firstForwardedValue |
| `web/.output/server/_libs/immer.mjs` | set, is |
| `web/.output/server/_libs/nanostores.mjs` | drainQueue, $atom.set, $atom.get, $atom.listen, $atom.off, ... |
| `web/.output/server/_libs/react-redux+[...].mjs` | get, getContext |
| `web/.output/server/_libs/recharts+[...].mjs` | weakMapMemoize, errorBarSlice.addErrorBar, defaultUniqBy, referenceElementsSlice.addDot, createCacheNode, ... |
| `web/.output/server/_libs/sonner.mjs` | getDefaultSwipeDirections |
| `web/.output/server/_libs/tanstack__history.mjs` | push |
| `web/.output/server/_libs/tanstack__query-core.mjs` | get |
| `web/.output/server/_libs/uqr.mjs` | reedSolomonComputeDivisor, addBorder, reedSolomonMultiply, toUtf8ByteArray, reedSolomonComputeRemainder |
| `web/.output/server/index.mjs` | defaultHandler |

## Connected Communities

- **server/_libs +6 dirs · slice** (26 cross-edges)
- **server/_libs +6 dirs · set** (15 cross-edges)
- **server/_libs +6 dirs · defineProperty** (14 cross-edges)
- **server/_libs +3 dirs · push** (11 cross-edges)
- **server/_ssr +5 dirs · from** (8 cross-edges)
- **server/_libs +4 dirs · charCodeAt** (7 cross-edges)
- **server/_libs +4 dirs · max** (6 cross-edges)
- **server/_ssr +5 dirs · toLowerCase** (5 cross-edges)
- **_libs/@better-auth +6 dirs** (5 cross-edges)
- **.output/server · map** (4 cross-edges)
- **.output/server · performWork** (3 cross-edges)
- **server/_libs +5 dirs · getPrototypeOf** (2 cross-edges)
- **server/_libs +5 dirs · includes** (2 cross-edges)
- **. +3 dirs · shift** (1 cross-edges)
- **server/_libs · tryNavigation** (1 cross-edges)
- **.output/server · get** (1 cross-edges)
- **server/_libs · finalize** (1 cross-edges)
- **_libs/@better-auth +3 dirs · getCurrentAdapter** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-156")
explore(operation:"context", task:"understand server/_libs +4 dirs · get", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
