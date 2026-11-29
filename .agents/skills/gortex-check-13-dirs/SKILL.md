---
name: gortex-check-13-dirs
description: "Work in the check +13 dirs area — 913 symbols across 31 files (82% cohesion)"
---

# check +13 dirs

913 symbols | 31 files | 82% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `engine/cmd/warppulse-engine/main.go`
- `engine/internal/agent/client.go`
- `engine/internal/agent/client_test.go`
- `engine/internal/agenthub/combine.go`
- `engine/internal/agenthub/combine_test.go`
- `engine/internal/agenthub/hub.go`
- `engine/internal/agenthub/hub_test.go`
- `engine/internal/check/check.go`
- `engine/internal/check/http.go`
- `engine/internal/check/net.go`
- `engine/internal/check/proto.go`
- `engine/internal/check/proto_test.go`
- `engine/internal/cli/cli.go`
- `engine/internal/discovery/discovery.go`
- `engine/internal/engine/engine.go`
- `engine/internal/engine/engine_test.go`
- `engine/internal/engine/outbox.go`
- `engine/internal/engine/rollup.go`
- `engine/internal/hostinfo/hostinfo.go`
- `engine/internal/hostinfo/hostinfo_test.go`
- `engine/internal/notify/notify.go`
- `engine/internal/notify/notify_test.go`
- `engine/internal/otlp/otlp.go`
- `engine/internal/store/discovery.go`
- `engine/internal/store/reports.go`
- `engine/internal/store/store.go`
- `engine/internal/store/subscribers.go`
- `external-call::dep:golang.org/x/net/http2/h2c`
- `external-call::dep:golang.org/x/net/icmp`
- `external-call::dep:golang.org/x/net/websocket`

## Key Files

| File | Symbols |
|------|---------|
| `` | Sorted, Since, NewTextHandler, Errorf, uint32, ... |
| `engine/cmd/warppulse-engine/main.go` | err, ctx, log, deadline, s, ... |
| `engine/internal/agent/client.go` | every, minBackoff, discoverLoop, cs, closure@99, ... |
| `engine/internal/agent/client_test.go` | up, done, closure@28, TestReconnectsWithTokenAfterTheHubDropsIt, c, ... |
| `engine/internal/agenthub/combine.go` | okLat, failing, l, allLat, sumAll, ... |
| `engine/internal/agenthub/combine_test.go` | closure@11, tests, got, up, closure@14, ... |
| `engine/internal/agenthub/hub.go` | err, a, reply, job, send, ... |
| `engine/internal/agenthub/hub_test.go` | ctx, TestRejectsUnknownToken, container, req, Collect, ... |
| `engine/internal/check/check.go` | Message, start, isPrivate, OK, m, ... |
| `engine/internal/check/http.go` | isRange, cfg, v, err1, verb, ... |
| `engine/internal/check/net.go` | err, ping, ips, echo, parsed, ... |
| `engine/internal/check/proto.go` | serving, TLS, body, ctx, ctx, ... |
| `engine/internal/check/proto_test.go` | myHost, addr, junkPort, imapHost, smtpHost, ... |
| `engine/internal/cli/cli.go` | stdout, stdin, line, confirm |
| `engine/internal/discovery/discovery.go` | Names, c, t, out, FromContainers, ... |
| `engine/internal/engine/engine.go` | Prober |
| `engine/internal/engine/engine_test.go` | TestBackoff, m, t, Send, PublicWebhook, ... |
| `engine/internal/engine/outbox.go` | attempts, backoff |
| `engine/internal/engine/rollup.go` | start, err, err, size, ctx, ... |
| `engine/internal/hostinfo/hostinfo.go` | dockerLogs, raw, n, MemUsedPct, err, ... |
| `engine/internal/hostinfo/hostinfo_test.go` | srv, closure@44, fakeDocker, sock, frame, ... |
| `engine/internal/notify/notify.go` | conn, err, err, out, c, ... |
| `engine/internal/notify/notify_test.go` | TestEmailHeadersAndNoInjection, got, s, err, host, ... |
| `engine/internal/otlp/otlp.go` | m, TimeUnixNano, ok, ts, err, ... |
| `engine/internal/store/discovery.go` | itoa, n |
| `engine/internal/store/reports.go` | err, to, e, Total, OrgReport, ... |
| `engine/internal/store/store.go` | Close |
| `engine/internal/store/subscribers.go` | out, out, err, UnannouncedUpdates, ctx, ... |
| `external-call::dep:golang.org/x/net/http2/h2c` | golang.org/x/net/http2/h2c |
| `external-call::dep:golang.org/x/net/icmp` | golang.org/x/net/icmp |
| `external-call::dep:golang.org/x/net/websocket` | golang.org/x/net/websocket |

## Connected Communities

- **engine +19 dirs** (82 cross-edges)
- **agenthub +2 dirs** (7 cross-edges)
- **. +3 dirs · mon** (7 cross-edges)
- **. +1 dirs · writeJSON** (5 cross-edges)
- **hostinfo +1 dirs** (1 cross-edges)
- **agent** (1 cross-edges)
- **. +5 dirs** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-4")
explore(operation:"context", task:"understand check +13 dirs", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
