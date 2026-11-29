---
name: gortex-server-libs-3-dirs-createelement
description: "Work in the server/_libs +3 dirs · createElement area — 182 symbols across 6 files (80% cohesion)"
---

# server/_libs +3 dirs · createElement

182 symbols | 6 files | 80% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/.output/server/_libs/@base-ui/react+[...].mjs`
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs`
- `web/.output/server/_libs/class-variance-authority+clsx.mjs`
- `web/.output/server/_libs/d3-scale+[...].mjs`
- `web/.output/server/_libs/recharts+[...].mjs`

## Key Files

| File | Symbols |
|------|---------|
| `` | createElement |
| `web/.output/server/_libs/@base-ui/react+[...].mjs` | resolveRenderedId, useRenderedId, unwrapLazyRenderProp, resolvePopupLabel, isValidElement |
| `web/.output/server/_libs/@tanstack/react-router+[...].mjs` | content.fallback |
| `web/.output/server/_libs/class-variance-authority+clsx.mjs` | clsx |
| `web/.output/server/_libs/d3-scale+[...].mjs` | bimap, constants, normalize |
| `web/.output/server/_libs/recharts+[...].mjs` | getStrokeDasharray, _objectWithoutPropertiesLoose$2, _extends$9, BarLabelListProvider, useIsInChartContext, ... |

## Entry Points

- `web/.output/server/_libs/recharts+[...].mjs::CartesianGrid`
- `web/.output/server/_libs/recharts+[...].mjs::AreaWithAnimation`
- `web/.output/server/_libs/recharts+[...].mjs::CurveWithAnimation`
- `web/.output/server/_libs/recharts+[...].mjs::YAxisImpl`
- `web/.output/server/_libs/recharts+[...].mjs::RectanglesWithAnimation`

## Connected Communities

- **server/_libs +6 dirs · defineProperty** (60 cross-edges)
- **.output/server · map** (22 cross-edges)
- **server/_libs +6 dirs · slice** (17 cross-edges)
- **server/_libs · dispatch** (8 cross-edges)
- **server/_libs +4 dirs · max** (8 cross-edges)
- **server/_libs +6 dirs · set** (8 cross-edges)
- **server/_libs +4 dirs · get** (4 cross-edges)
- **_libs/@better-auth +3 dirs · createAuthContext** (2 cross-edges)
- **server/_libs +5 dirs · includes** (2 cross-edges)
- **server/_libs +5 dirs · FloatingFocusManager** (2 cross-edges)
- **server/_libs · castDraft** (1 cross-edges)
- **server/_ssr +5 dirs · from** (1 cross-edges)
- **_libs/@better-auth +3 dirs · getCurrentAdapter** (1 cross-edges)
- **_libs/@better-auth +6 dirs** (1 cross-edges)
- **server/_libs · effect** (1 cross-edges)
- **server/_libs · _objectSpread$9** (1 cross-edges)
- **server/_libs · configureStore** (1 cross-edges)
- **server/_libs +5 dirs · getPrototypeOf** (1 cross-edges)
- **_libs/@base-ui · getBoundingClientRect** (1 cross-edges)
- **server/_libs · removeListener** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-167")
explore(operation:"context", task:"understand server/_libs +3 dirs · createElement", format:"gcx")
relations(operation:"usages", target:{symbol:"web/.output/server/_libs/recharts+[...].mjs::CartesianGrid"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
