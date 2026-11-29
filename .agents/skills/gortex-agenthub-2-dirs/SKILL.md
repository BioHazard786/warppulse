---
name: gortex-agenthub-2-dirs
description: "Work in the agenthub +2 dirs area — 122 symbols across 4 files (74% cohesion)"
---

# agenthub +2 dirs

122 symbols | 4 files | 74% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `engine/internal/agent/watchdog_test.go`
- `engine/internal/agenthub/hub.go`
- `engine/internal/agenthub/hub_test.go`

## Key Files

| File | Symbols |
|------|---------|
| `` | context, WithCancel, Background |
| `engine/internal/agent/watchdog_test.go` | t0, w, TestWatchdogStartsCountingFromStart, t, closure@41, ... |
| `engine/internal/agenthub/hub.go` | s, r, out, out, got, ... |
| `engine/internal/agenthub/hub_test.go` | closure@81, ok, f, ctx, t, ... |

## Connected Communities

- **engine +19 dirs** (31 cross-edges)
- **check +13 dirs** (22 cross-edges)
- **agent** (2 cross-edges)
- **. +3 dirs · mon** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-1")
explore(operation:"context", task:"understand agenthub +2 dirs", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
