---
name: gortex-server-libs-5-dirs-floatingfocusmanager
description: "Work in the server/_libs +5 dirs · FloatingFocusManager area — 205 symbols across 9 files (74% cohesion)"
---

# server/_libs +5 dirs · FloatingFocusManager

205 symbols | 9 files | 74% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/.output/server/_libs/@base-ui/react+[...].mjs`
- `web/.output/server/_libs/@better-auth/api-key+[...].mjs`
- `web/.output/server/_libs/@better-auth/core+[...].mjs`
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs`
- `web/.output/server/_libs/recharts+[...].mjs`
- `web/.output/server/_libs/sonner.mjs`
- `web/.output/server/_libs/tanstack__history.mjs`
- `web/.output/server/_ssr/session-CjZ-cOof.mjs`

## Key Files

| File | Symbols |
|------|---------|
| `` | setAttribute, find, getElementsByTagName, createTextNode, querySelector, ... |
| `web/.output/server/_libs/@base-ui/react+[...].mjs` | handlePointerEnd, mergedProps.onMouseDown, TabsTab, createAttribute, dismiss.outsidePress, ... |
| `web/.output/server/_libs/@better-auth/api-key+[...].mjs` | createRateLimitKey |
| `web/.output/server/_libs/@better-auth/core+[...].mjs` | createAtomicFallbacks |
| `web/.output/server/_libs/@tanstack/react-router+[...].mjs` | previousAt, setScriptAttrs, listenForAbort, Script |
| `web/.output/server/_libs/recharts+[...].mjs` | resolveTransitionProperty, selectXAxisIdFromGraphicalItemId, selectYAxisIdFromGraphicalItemId, TooltipBoundingBoxImpl, usePrefersReducedMotion |
| `web/.output/server/_libs/sonner.mjs` | onBlur, __insertCSS |
| `web/.output/server/_libs/tanstack__history.mjs` | history.destroy |
| `web/.output/server/_ssr/session-CjZ-cOof.mjs` | resolveRateLimitConfig, getDefaultSpecialRules, pathMatcher, getPluginFn |

## Entry Points

- `web/.output/server/_libs/@base-ui/react+[...].mjs::FloatingFocusManager`
- `web/.output/server/_libs/@base-ui/react+[...].mjs::handleFocusOutside`
- `web/.output/server/_libs/@base-ui/react+[...].mjs::onMouseEnter`

## Connected Communities

- **server/_libs · useIsoLayoutEffect** (70 cross-edges)
- **server/_libs +6 dirs · defineProperty** (21 cross-edges)
- **_libs/@base-ui · getBoundingClientRect** (21 cross-edges)
- **server/_libs +5 dirs · includes** (10 cross-edges)
- **server/_libs +6 dirs · set** (10 cross-edges)
- **server/_libs +6 dirs · slice** (9 cross-edges)
- **server/_ssr +5 dirs · from** (6 cross-edges)
- **server/_libs +3 dirs · createElement** (6 cross-edges)
- **_libs/@base-ui · onMouseDown** (4 cross-edges)
- **_libs/@base-ui +5 dirs** (2 cross-edges)
- **server/_libs +7 dirs** (1 cross-edges)
- **.output/server · close** (1 cross-edges)
- **routes/_app +11 dirs** (1 cross-edges)
- **server/_libs · createTelemetry** (1 cross-edges)
- **server/_libs +4 dirs · max** (1 cross-edges)
- **_libs/@better-auth +3 dirs · createAuthContext** (1 cross-edges)
- **server/_ssr +5 dirs · toLowerCase** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-32")
explore(operation:"context", task:"understand server/_libs +5 dirs · FloatingFocusManager", format:"gcx")
relations(operation:"usages", target:{symbol:"web/.output/server/_libs/@base-ui/react+[...].mjs::FloatingFocusManager"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
