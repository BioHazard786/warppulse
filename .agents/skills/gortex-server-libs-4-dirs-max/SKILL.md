---
name: gortex-server-libs-4-dirs-max
description: "Work in the server/_libs +4 dirs · max area — 250 symbols across 19 files (79% cohesion)"
---

# server/_libs +4 dirs · max

250 symbols | 19 files | 79% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `web/.output/server/_libs/@better-auth/core+[...].mjs`
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs`
- `web/.output/server/_libs/class-variance-authority+clsx.mjs`
- `web/.output/server/_libs/d3-array.mjs`
- `web/.output/server/_libs/d3-color.mjs`
- `web/.output/server/_libs/d3-format.mjs`
- `web/.output/server/_libs/d3-interpolate.mjs`
- `web/.output/server/_libs/d3-path.mjs`
- `web/.output/server/_libs/d3-scale+[...].mjs`
- `web/.output/server/_libs/d3-shape.mjs`
- `web/.output/server/_libs/decimal.js-light.mjs`
- `web/.output/server/_libs/es-toolkit.mjs`
- `web/.output/server/_libs/h3+rou3+srvx.mjs`
- `web/.output/server/_libs/recharts+[...].mjs`
- `web/.output/server/_libs/sonner.mjs`
- `web/.output/server/_libs/tanstack__query-core.mjs`
- `web/.output/server/_libs/tanstack__react-query.mjs`
- `web/.output/server/_ssr/session-CjZ-cOof.mjs`

## Key Files

| File | Symbols |
|------|---------|
| `` | every, toPrecision, reverse |
| `web/.output/server/_libs/@better-auth/core+[...].mjs` | adapterTestDebugLogs.printDebugLogs |
| `web/.output/server/_libs/@tanstack/react-router+[...].mjs` | clz32Fallback, encodeStringSource, clz32Fallback, encodeIntoBoundedChunk |
| `web/.output/server/_libs/class-variance-authority+clsx.mjs` | r |
| `web/.output/server/_libs/d3-array.mjs` | ascendingDefined, ticks, quantile, ascending, center, ... |
| `web/.output/server/_libs/d3-color.mjs` | rgb_formatRgb, color, lrgb2rgb, lab, hcl, ... |
| `web/.output/server/_libs/d3-format.mjs` | formatPrefixAuto, formatNumerals, exponent, formatLocale, format, ... |
| `web/.output/server/_libs/d3-interpolate.mjs` | value, zoomRho, tanh, cubehelix, cubehelixGamma, ... |
| `web/.output/server/_libs/d3-path.mjs` | appendRound, equalRound, equal |
| `web/.output/server/_libs/d3-scale+[...].mjs` | polymap, nice, scale, scale, quantize, ... |
| `web/.output/server/_libs/d3-shape.mjs` | triangle.draw, diamond.draw, circle.draw, square.draw, cross.draw, ... |
| `web/.output/server/_libs/decimal.js-light.mjs` | getLn10, getBase10Exponent, mathpow, ln, compare, ... |
| `web/.output/server/_libs/es-toolkit.mjs` | toNumber, doesMatch, isIterateeCall, sortBy, range, ... |
| `web/.output/server/_libs/h3+rou3+srvx.mjs` | printListening |
| `web/.output/server/_libs/recharts+[...].mjs` | rechartsScaleFactory, extendDomain, parseColor, isWellBehavedNumber, domain, ... |
| `web/.output/server/_libs/sonner.mjs` | handleKeyDown |
| `web/.output/server/_libs/tanstack__query-core.mjs` | defaultRetryDelay, timeUntilStale |
| `web/.output/server/_libs/tanstack__react-query.mjs` | clamp |
| `web/.output/server/_ssr/session-CjZ-cOof.mjs` | estimateEntropy$1, estimateEntropy |

## Entry Points

- `web/.output/server/_libs/recharts+[...].mjs::calculateStep`

## Connected Communities

- **server/_libs +6 dirs · slice** (32 cross-edges)
- **.output/server · map** (14 cross-edges)
- **server/_libs +4 dirs · get** (12 cross-edges)
- **server/_libs +3 dirs · push** (11 cross-edges)
- **server/_libs +6 dirs · set** (11 cross-edges)
- **server/_ssr +5 dirs · from** (10 cross-edges)
- **server/_libs +3 dirs · createElement** (7 cross-edges)
- **server/_libs · constant** (4 cross-edges)
- **server/_libs +5 dirs · includes** (3 cross-edges)
- **server/_libs +6 dirs · defineProperty** (3 cross-edges)
- **server/_libs · copy** (3 cross-edges)
- **server/_libs · formatLocale** (2 cross-edges)
- **server/_ssr +5 dirs · toLowerCase** (2 cross-edges)
- **server/_libs +5 dirs · FloatingFocusManager** (2 cross-edges)
- **server/_libs +5 dirs · assign** (2 cross-edges)
- **. +2 dirs · serialize$1** (2 cross-edges)
- **server/_libs +4 dirs · charCodeAt** (2 cross-edges)
- **. +3 dirs · shift** (1 cross-edges)
- **server/_libs · getD3ScaleName** (1 cross-edges)
- **.output/server · continueRequest** (1 cross-edges)
- **.output/server · setCookieCache** (1 cross-edges)
- **_libs/@better-auth +3 dirs · getCurrentAdapter** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-170")
explore(operation:"context", task:"understand server/_libs +4 dirs · max", format:"gcx")
relations(operation:"usages", target:{symbol:"web/.output/server/_libs/recharts+[...].mjs::calculateStep"}, format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
