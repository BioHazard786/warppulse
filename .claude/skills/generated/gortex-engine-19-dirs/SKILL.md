---
name: gortex-engine-19-dirs
description: "Work in the engine +19 dirs area — 1885 symbols across 54 files (90% cohesion)"
---

# engine +19 dirs

1885 symbols | 54 files | 90% cohesion

## When to Use

Use this skill when working on files in:
- ``
- `Makefile`
- `engine/cmd/warppulse-agent/main.go`
- `engine/cmd/warppulse-engine/main.go`
- `engine/internal/agenthub/hub.go`
- `engine/internal/agenthub/hub_test.go`
- `engine/internal/api/api.go`
- `engine/internal/api/api_test.go`
- `engine/internal/check/check_test.go`
- `engine/internal/check/http.go`
- `engine/internal/cli/cli.go`
- `engine/internal/cli/cli_test.go`
- `engine/internal/discovery/discovery.go`
- `engine/internal/discovery/discovery_test.go`
- `engine/internal/engine/anomaly.go`
- `engine/internal/engine/anomaly_test.go`
- `engine/internal/engine/discovery.go`
- `engine/internal/engine/discovery_test.go`
- `engine/internal/engine/engine.go`
- `engine/internal/engine/engine_test.go`
- `engine/internal/engine/escalation_test.go`
- `engine/internal/engine/events.go`
- `engine/internal/engine/metrics.go`
- `engine/internal/engine/metrics_test.go`
- `engine/internal/engine/outbox.go`
- `engine/internal/engine/report.go`
- `engine/internal/engine/report_test.go`
- `engine/internal/engine/rollup.go`
- `engine/internal/engine/rollup_test.go`
- `engine/internal/engine/snapshots_test.go`
- `engine/internal/engine/subscribers.go`
- `engine/internal/engine/subscribers_test.go`
- `engine/internal/hostinfo/hostinfo.go`
- `engine/internal/hostinfo/hostinfo_test.go`
- `engine/internal/notify/notify.go`
- `engine/internal/notify/notify_test.go`
- `engine/internal/otlp/otlp_test.go`
- `engine/internal/secrets/secrets.go`
- `engine/internal/secrets/secrets_test.go`
- `engine/internal/state/state.go`
- `engine/internal/state/state_test.go`
- `engine/internal/store/agents_test.go`
- `engine/internal/store/anomaly.go`
- `engine/internal/store/discovery.go`
- `engine/internal/store/discovery_test.go`
- `engine/internal/store/reports.go`
- `engine/internal/store/store.go`
- `engine/internal/store/store_test.go`
- `engine/internal/store/subscribers.go`
- `engine/internal/storetest/storetest.go`
- `web/.output/server/_libs/@base-ui/react+[...].mjs`
- `web/.output/server/_libs/@tanstack/react-router+[...].mjs`
- `web/.output/server/_libs/eventemitter3.mjs`
- `web/.output/server/_ssr/auth-client-Ca-c76AN.mjs`

## Key Files

| File | Symbols |
|------|---------|
| `` | max, slices, time, json, any, ... |
| `Makefile` | up |
| `engine/cmd/warppulse-agent/main.go` | name, ch, watchdog, cfg, channel, ... |
| `engine/cmd/warppulse-engine/main.go` | discoverFunc, cfg, cmpOr, a, closure@160, ... |
| `engine/internal/agenthub/hub.go` | token, SecretKey, sum, box, New, ... |
| `engine/internal/agenthub/hub_test.go` | sum, token, hash |
| `engine/internal/api/api.go` | n, err, w, metrics, r, ... |
| `engine/internal/api/api_test.go` | t, resp, resp, method, resp, ... |
| `engine/internal/check/check_test.go` | want, got, t, cases, path, ... |
| `engine/internal/check/http.go` | raw, i, ok, s, err, ... |
| `engine/internal/cli/cli.go` | err, stdout, plan, Update, env, ... |
| `engine/internal/cli/cli_test.go` | writeFile, err, run, srv, method, ... |
| `engine/internal/discovery/discovery.go` | err, c, err, List, all, ... |
| `engine/internal/discovery/discovery_test.go` | TestFromContainers, cfg, errs, t, got, ... |
| `engine/internal/engine/anomaly.go` | p95, err, err, err, hours, ... |
| `engine/internal/engine/anomaly_test.go` | c, now, h, s, t, ... |
| `engine/internal/engine/discovery.go` | err, orgID, ctx, errs, err, ... |
| `engine/internal/engine/discovery_test.go` | e, n, s, t, n, ... |
| `engine/internal/engine/engine.go` | Prober, Events, ctx, due, s, ... |
| `engine/internal/engine/engine_test.go` | Email, got, after, s, clock, ... |
| `engine/internal/engine/escalation_test.go` | e, err, c, got, got, ... |
| `engine/internal/engine/events.go` | closure@29, ch, Ts, mu, NewHub, ... |
| `engine/internal/engine/metrics.go` | rows, ExportMetrics, err, ctx, ms, ... |
| `engine/internal/engine/metrics_test.go` | e, ex, TestExportMetrics, m, t |
| `engine/internal/engine/outbox.go` | ctx, err, err, items, p, ... |
| `engine/internal/engine/report.go` | err, b, uptime, ctx, to, ... |
| `engine/internal/engine/report_test.go` | recipients, text, e, u, oct, ... |
| `engine/internal/engine/rollup.go` | p95, ctx, s, stmts, lat, ... |
| `engine/internal/engine/rollup_test.go` | t, e, err, day, n, ... |
| `engine/internal/engine/snapshots_test.go` | Snapshots, fakeSnapshots, t, got, c, ... |
| `engine/internal/engine/subscribers.go` | p, updates, message, pageURL, p, ... |
| `engine/internal/engine/subscribers_test.go` | t, q, raw, rows, TestAnnounceToSubscribers, ... |
| `engine/internal/hostinfo/hostinfo.go` | closure@163, client, ctx, b, req, ... |
| `engine/internal/hostinfo/hostinfo_test.go` | c, TestCollect, t, s |
| `engine/internal/notify/notify.go` | TelegramAPI, icon, err, body, priority, ... |
| `engine/internal/notify/notify_test.go` | TestEmailWithoutSMTPConfigured, s, t, err, config, ... |
| `engine/internal/otlp/otlp_test.go` | path, sub, auth, TestExportSendsOTLPJSON, lat, ... |
| `engine/internal/secrets/secrets.go` | aead, enc, err, gcm, err, ... |
| `engine/internal/secrets/secrets_test.go` | err, TestOpenJSONEmptyEnvelope, err, got, t, ... |
| `engine/internal/state/state.go` | action, InMaintenance, Retries, status, s, ... |
| `engine/internal/state/state_test.go` | cases, got, t, want, c, ... |
| `engine/internal/store/agents_test.go` | got, a, m, err, t, ... |
| `engine/internal/store/anomaly.go` | err, HourlyP95s, err, now, MarkAnomalyAlerted, ... |
| `engine/internal/store/discovery.go` | OrgID, orgID, key, idOrSlug, r, ... |
| `engine/internal/store/discovery_test.go` | org, created, n, n, m, ... |
| `engine/internal/store/reports.go` | month, orgID, now, ctx, err, ... |
| `engine/internal/store/store.go` | State, Monitor, st, LoadState, row, ... |
| `engine/internal/store/store_test.go` | end, err, t, s, err, ... |
| `engine/internal/store/subscribers.go` | Status, Message, MarkAnnounced, Source, Kind, ... |
| `engine/internal/storetest/storetest.go` | Link, typ, location, s, Interval, ... |
| `web/.output/server/_libs/@base-ui/react+[...].mjs` | Component |
| `web/.output/server/_libs/@tanstack/react-router+[...].mjs` | renderWithHooks |
| `web/.output/server/_libs/eventemitter3.mjs` | Events |
| `web/.output/server/_ssr/auth-client-Ca-c76AN.mjs` | baseURL |

## Connected Communities

- **check +13 dirs** (131 cross-edges)
- **. +3 dirs · mon** (9 cross-edges)
- **agenthub +2 dirs** (9 cross-edges)
- **. +1 dirs · writeJSON** (6 cross-edges)
- **hostinfo +1 dirs** (5 cross-edges)
- **. +5 dirs** (4 cross-edges)
- **.output/server · performWork** (1 cross-edges)
- **. +1 dirs · Migrate** (1 cross-edges)

## How to Explore

```
analyze(operation:"communities", id:"community-7")
explore(operation:"context", task:"understand engine +19 dirs", format:"gcx")
```

_`format: "gcx"` returns the [GCX1 compact wire format](../../docs/wire-format.md) — round-trippable, ~27% fewer tokens than JSON. Drop it for JSON output; agents using `@gortex/wire` or the Go `github.com/gortexhq/gcx-go` package decode either._
