---
name: gortex-libs-better-auth-freeze
description: "Work in the _libs/@better-auth · freeze area — 286 symbols across 2 files (90% cohesion)"
---

# _libs/@better-auth · freeze

286 symbols | 2 files | 90% cohesion

## When to Use

Use this skill when working on files in:
- `web/.output/server/_libs/@better-auth/api-key+[...].mjs`
- `web/.output/server/_libs/@better-auth/kysely-adapter+[...].mjs`

## Key Files

| File | Symbols |
|------|---------|
| `web/.output/server/_libs/@better-auth/api-key+[...].mjs` | defineRequestState, handleReadonlyResult |
| `web/.output/server/_libs/@better-auth/kysely-adapter+[...].mjs` | parseReferenceExpressionOrList, OrderByItemNode.cloneWith, eb.ref, JoinNode.createWithOn, parseMergeWhen, ... |

## Connected Communities

- **_libs/@better-auth · toOperationNode** (27 cross-edges)
- **_libs/@better-auth +6 dirs** (7 cross-edges)
- **server/_ssr +5 dirs · from** (7 cross-edges)
- **server/_libs +6 dirs · set** (6 cross-edges)
- **server/_libs +5 dirs · includes** (5 cross-edges)
- **server/_libs +6 dirs · slice** (4 cross-edges)
- **server/_libs +6 dirs · defineProperty** (3 cross-edges)
- **_libs/@better-auth · expr** (2 cross-edges)
- **_libs/@better-auth · createQueryId** (1 cross-edges)
- **server/_libs +4 dirs · charCodeAt** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-97")
explore(operation:"context", task:"understand _libs/@better-auth · freeze", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
