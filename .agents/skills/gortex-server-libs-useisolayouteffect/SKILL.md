---
name: gortex-server-libs-useisolayouteffect
description: "Work in the server/_libs · useIsoLayoutEffect area — 272 symbols across 2 files (83% cohesion)"
---

# server/_libs · useIsoLayoutEffect

272 symbols | 2 files | 83% cohesion

## When to Use

Use this skill when working on files in:
- `web/.output/server/_libs/@base-ui/react+[...].mjs`
- `web/.output/server/_libs/recharts+[...].mjs`

## Key Files

| File | Symbols |
|------|---------|
| `web/.output/server/_libs/@base-ui/react+[...].mjs` | useTriggerDataForwarding, MenuPortal, ItemIndicator, after, SelectPopup, ... |
| `web/.output/server/_libs/recharts+[...].mjs` | useUniqueId |

## Entry Points

- `web/.output/server/_libs/@base-ui/react+[...].mjs::SelectRoot`
- `web/.output/server/_libs/@base-ui/react+[...].mjs::CompositeList`
- `web/.output/server/_libs/@base-ui/react+[...].mjs::DialogInteractions`
- `web/.output/server/_libs/@base-ui/react+[...].mjs::useBaseUIFloating`

## Connected Communities

- **server/_libs +5 dirs · FloatingFocusManager** (60 cross-edges)
- **server/_libs +6 dirs · set** (26 cross-edges)
- **_libs/@base-ui · getBoundingClientRect** (24 cross-edges)
- **server/_libs +6 dirs · defineProperty** (13 cross-edges)
- **server/_libs +3 dirs · createElement** (6 cross-edges)
- **server/_ssr +5 dirs · toLowerCase** (4 cross-edges)
- **server/_libs +6 dirs · slice** (4 cross-edges)
- **. +1 dirs · dispatchClickWithModifiers** (3 cross-edges)
- **server/_libs +5 dirs · includes** (3 cross-edges)
- **_libs/@base-ui · useAnchorPositioningWithHook** (3 cross-edges)
- **_libs/@base-ui · scrollNextItem** (3 cross-edges)
- **_libs/@base-ui · onMouseDown** (2 cross-edges)
- **server/_libs +7 dirs** (2 cross-edges)
- **server/_libs +4 dirs · max** (2 cross-edges)
- **. +3 dirs · executeServerLane** (2 cross-edges)
- **server/_libs +4 dirs · charCodeAt** (2 cross-edges)
- **_libs/@base-ui · useFloating** (1 cross-edges)
- **server/_libs +5 dirs · assign** (1 cross-edges)
- **server/_ssr +5 dirs · from** (1 cross-edges)
- **.output/server · close** (1 cross-edges)
- **_libs/@better-auth +6 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-39")
explore(operation:"context", task:"understand server/_libs · useIsoLayoutEffect", format:"gcx")
relations(operation:"usages", target:{symbol:"web/.output/server/_libs/@base-ui/react+[...].mjs::SelectRoot"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
