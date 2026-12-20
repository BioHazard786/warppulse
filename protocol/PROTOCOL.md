# Warppulse contracts

The web app (TypeScript) and the engine (Go) share one SQLite file and a few formats.
Each format below has a test vector in `fixtures/` that tests on **both** sides check.

## 1. Database ownership

- The schema is defined in `web/src/db/schema.ts` and `web/src/db/auth-schema.ts`. Only Drizzle migrations (`web/drizzle/`) change it, and the web app applies them when it starts.
- The engine refuses to start until the tables it needs exist (`engine/internal/store.CheckSchema`). The engine's tests apply the real `web/drizzle/*.sql` files, so a schema change that breaks the engine fails `go test`.
- Timestamps are unix **milliseconds** in integer columns. JSON is stored in text columns.

| Written by web | Written by engine |
|---|---|
| `monitors`, `monitor_channels`, `monitor_agents`, `agents` (except `last_seen_at`), `notification_channels`, `status_pages`, `status_page_components`, `maintenance_windows`, `audit_log`, manual `incidents` / `incident_updates` | `results`, `rollups`, `monitor_state`, automatic `incidents` / `incident_updates`, `outbox` delivery state, `agents.last_seen_at`, `snapshots`, `incident_updates.subscribers_notified_at`, and `monitors` rows with a `discovered_key` (§10) |

Every 5 s the engine reloads the enabled monitors and restarts any whose `updated_at` changed.

## 2. Secret envelope (`fixtures/secret-envelope.json`)

The web app encrypts notification tokens and secret HTTP headers, and the engine decrypts them.

```
v1:<base64url(nonce, 12 bytes)>:<base64url(ciphertext || 16-byte GCM tag)>
key = SHA-256(utf8(WARPPULSE_SECRET_KEY)), cipher = AES-256-GCM, no AAD
```

The plaintext is JSON:

| Where | Shape |
|---|---|
| `monitors.secret` (http only) | `{"headers": {"Authorization": "Bearer …"}}` |
| webhook channel | `{"url": "…", "signingSecret": "…"}` |
| telegram | `{"botToken": "…"}` + config `{"chatId": "…"}` |
| discord, slack | `{"webhookUrl": "…"}` |
| ntfy | `{"token": "…"}` + config `{"server": "…", "topic": "…"}` |
| email | no secret; config `{"to": "a@x.com, b@x.com"}`; SMTP settings come from the engine's environment |

## 3. Outbox

The web app never sends anything itself. It inserts a row into `outbox`, and the engine delivers it:

- retry backoff starts at 30 s, doubles each attempt, and is capped at 1 h
- after 8 failed attempts the row is marked `failed`

- `kind = "notify"` with `channel_id`: the payload is a **notification message** (section 4).
- `kind = "email"`: the payload is `{"to": ["…"], "subject": "…", "body": "…", "headers"?: {…}}`. Invitations and subscriber mails use this. Line breaks in the subject and header values are stripped.
- `kind = "webhook"`: the payload is `{"url": "https://…", "body": {…}}`, a subscriber webhook. The engine POSTs `body` as JSON, refuses private addresses at connect time whatever `WARPPULSE_BLOCK_PRIVATE_TARGETS` says, and does not follow redirects.

### Latency anomalies

For monitors with `latency_anomaly = 1`, every 5 minutes the engine compares:

- the p95 of successful checks in the last hour (at least 5 samples), against
- the median of hourly `rollups.latency_p95` over the previous 7 days (at least 24 hours of data).

If the p95 is more than 2× the baseline and at least 100 ms above it, the engine sends `latency.anomaly` (status `degraded`) to the immediate channels and sets `monitor_state.anomaly_alerted_at`. The next alert can come after 6 hours at the earliest.

### Escalation

`notification_channels.escalate_after_minutes` controls when a channel hears about an incident:

- `0`: it gets `incident.opened` straight away.
- `N > 0`: once the incident has been `open` (not acknowledged) for N minutes, it gets one `incident.escalated`, and the engine records it in `incident_escalations`.

`incident.resolved` and `incident.reminder` go to the immediate channels plus every channel already escalated for that incident.

## 4. Notification message / webhook body (`fixtures/webhook-signature.json`)

```json
{
  "event": "incident.opened | incident.resolved | incident.reminder | test",
  "status": "down | up",
  "title": "API is down",
  "body": "HTTP 503",
  "monitorId": "…",
  "monitorName": "API",
  "incidentId": "…",
  "url": "https://pulse.warplabs.info/monitors/…",
  "timestamp": "2026-03-10T12:00:00Z"
}
```

A webhook is sent as `POST` with `Content-Type: application/json` and these headers:

```
X-Warppulse-Event:     incident.opened
X-Warppulse-Timestamp: 1700000000                 (unix seconds)
X-Warppulse-Signature: sha256=<hex HMAC-SHA256(signingSecret, timestamp + "." + rawBody)>
```

To verify one:

1. Recompute the signature over the **raw** body.
2. Compare it with the header in constant time.
3. Reject old timestamps; 5 minutes is a sensible window.

## 5. Engine HTTP API

| Route | Auth | Purpose |
|---|---|---|
| `GET /healthz` | none | The database is reachable |
| `GET` or `POST /push/{token}?status=up\|down&msg=…` | the token | Heartbeat for push monitors |
| `POST /internal/run/{monitorId}` | `Bearer WARPPULSE_INTERNAL_KEY` | Check now; returns `{ok, degraded, latencyMs, message}` |
| `GET /internal/agents/{agentId}/snapshot` | `Bearer …` | Asks a connected agent for its host's usage now; returns a §7 snapshot without logs, `404` when it is offline |
| `GET /internal/events?org={id}` | `Bearer …` | SSE stream of one organization's results: `{type, monitorId, organizationId, status, ok, latencyMs, message, ts}` |
| `GET /metrics` | `Bearer …` | Prometheus gauges |
| `GET /agent/ws` | `Bearer <agent token>` | WebSocket for remote probes, see §7 |

The engine has no notion of users. The web app decides who may see which organization, and relays the event stream at `GET /api/events`.

## 6. Monitor config (`monitors.config`)

| type | config |
|---|---|
| http | `url, method, headers, body, acceptStatus ("200-299,404"), keyword, keywordInvert, jsonPath ("a.b.0"), jsonExpected, maxLatencyMs (slower = degraded), ignoreTls, followRedirects` |
| tcp | `host, port` |
| ping | `host`; unprivileged ICMP, so `net.ipv4.ping_group_range` must include the engine's group |
| dns | `host, recordType (A/AAAA/CNAME/MX/TXT/NS), expected, resolver ("ip:port")` |
| tls | `host, port (443), warnDays (14)` |
| domain | `domain, warnDays (30)`, looked up via RDAP |
| push | `{}`; uses `monitors.push_token` |
| smtp | `host, port (587), tls ("starttls" \| "tls" \| "none")`: greeting, EHLO, optional STARTTLS |
| imap | `host, port (993), tls ("tls" \| "starttls" \| "none")`: `* OK` greeting, optional STARTTLS |
| postgres | `host, port (5432)`: SSLRequest answered with `S`/`N` (no credentials) |
| mysql | `host, port (3306)`: reads the server handshake; an error packet such as "host not allowed" still counts as up |
| redis | `host, port (6379)`: `PING` → `+PONG` (or `-NOAUTH`, still up) |
| grpc | `host, port (443), service (""), tls (true)`: `grpc.health.v1.Health/Check` must answer `SERVING` |
| websocket | `url` (`ws://` or `wss://`): the upgrade handshake must succeed |

Validation is in `web/src/lib/monitor-schema.ts`. The checks themselves are in `engine/internal/check`.

## 7. Agents (`GET /agent/ws`)

A remote probe (`warppulse-agent`) dials the engine and keeps one WebSocket open. It never accepts inbound connections.

- **Token:** the dashboard creates `wpa_<43 base64url chars>` and shows it once. `agents.token_hash` holds its SHA-256 in hex. The agent sends `Authorization: Bearer <token>` on the upgrade request. An unknown token gets `401`.
- **Frames:** JSON text frames shaped `{type, id?, monitor?, result?}`.
  - hub → agent: `{"type":"check","id":"17","monitor":{"id","type","config","secret","timeoutSeconds"}}`
  - agent → hub: `{"type":"result","id":"17","result":{"ok","degraded","latencyMs","message"}}`
  - both ways: `{"type":"ping"}` every 20 s. Either side drops the connection after 60 s of silence.
- **Secrets:** the engine opens `monitors.secret` with `WARPPULSE_SECRET_KEY`, then reseals it in the §2 envelope with key text = `token_hash`. The agent derives the same key text from its token. `WARPPULSE_SECRET_KEY` never leaves the engine.
- **Liveness:** while an agent is connected, the engine writes `agents.last_seen_at` every 20 s. The dashboard counts an agent as online when that write is under 90 s old. Deleting an agent closes its connection at the next write.
- **Quorum:** a monitor with rows in `monitor_agents` is checked from each of those agents that is connected, in parallel, every interval.
  - Every location fails: the round is a failure, and the usual retries and incident follow.
  - Some locations fail: the round is `degraded` ("failing from us-east …"). No incident opens.
  - No assigned agent answers: the engine checks the monitor itself, and says so in the message.
  - Each location's own answer is also stored in `location_results`. These rows are pruned with the raw-result retention and feed the dashboard's per-location chart.
- **Snapshots:** hub → agent `{"type":"snapshot","id","container"}`, agent → hub `{"type":"snapshotResult","id","snapshot":{…}}`. The snapshot is `engine/internal/hostinfo.Snapshot`: `load1/5/15, cpuPct, memTotalMb, memUsedPct, diskPath, diskUsedPct, container, logs[], errors[]`. The engine stores one `snapshots` row per answering location (`engine` when the monitor has no agents). The `incident.opened` notifications are stored with `next_attempt_at` 8 s ahead; once the snapshots arrive, their text is appended to `body` and they are released at once.
- **Watchdog:** the agent treats every frame from the hub, pings included, as a heartbeat. If none arrives for `WARPPULSE_WATCHDOG_AFTER`, it sends one `watchdog.down` message through the channel in `WARPPULSE_WATCHDOG`. That is a §4 channel as JSON: `type`, plus that type's config and secret fields in plain text. When frames arrive again, it sends one `watchdog.up`. If an alert fails to send, the agent retries every 10 s.

## 8. Web API (`/api/v1`) and `warppulse.yaml`

`/api/v1` takes `Authorization: Bearer wpk_…`. Keys are Better Auth `@better-auth/api-key` keys owned by an organization (`apikey.reference_id`). `metadata.role` (`editor` or `viewer`) is the org role a key acts as.

| Route | Purpose |
|---|---|
| `GET /api/v1/monitors` | Monitors with their current status (JSON) |
| `GET /api/v1/config` | The workspace as `warppulse.yaml` |
| `POST /api/v1/config/plan` | Body: YAML. Returns `{create, update, delete, unchanged}`, all lists of monitor names. Changes nothing. |
| `POST /api/v1/config/apply` | Same body. Applies the file and returns the plan it carried out. Needs an `editor` key. |

Errors: `401` bad key, `403` role too low, `400 {"error": "API: config.url …"}` invalid file.

```yaml
version: 1
monitors:
  - name: API                 # the identity of the monitor; renaming = delete + create
    type: http                # any monitor type, config as in §6
    config: { url: https://api.example.com/health }
    intervalSeconds: 60       # every other field defaults like the dashboard form
    channels: [Ops Slack]     # notification channel names (create channels in the dashboard)
    locations: [eu-west]      # agent locations; every agent with that location
    secretHeaders: { Authorization: "Bearer ${API_TOKEN}" }  # optional; the CLI fills ${VAR} from the environment
```

Applying the file marks its monitors `managed`, which makes them read-only in the dashboard. A managed monitor missing from the file is deleted. Monitors made in the dashboard are only touched when the file names them, in which case they become managed. `export` never includes secret headers. A file without `secretHeaders` keeps the stored ones.

## 9. Status page subscribers

- **Signing up:** visitors subscribe on the public page by e-mail or with an https webhook. Rate limit: 5 per IP per page per 10 minutes. Locked pages must be unlocked first.
- **E-mail double opt-in:** the web app queues a mail with `/api/subscribe/confirm?token=…`. Until that link is opened, `subscribers.confirmed_at` stays null.
- **Webhooks:** confirmed straight away. Localhost and IP literals are refused.
- **Unsubscribing:** `/api/subscribe/unsubscribe?token=…`. `GET` shows a button, because mail scanners prefetch links. `POST` unsubscribes, which also serves RFC 8058 one-click via the `List-Unsubscribe` / `List-Unsubscribe-Post` mail headers.
- **Announcing:** every 2 s the engine takes `incident_updates` rows whose `subscribers_notified_at` is null. For each one, it queues one outbox row per confirmed subscriber of every page the incident appears on: the page's components, or `incidents.status_page_id`. Then it sets `subscribers_notified_at`.
  - Automatic updates use the public wording: title `<component name> outage`, and the fixed messages in `web/src/server/domain/status-pages.ts` (`AUTO_MESSAGES`).
  - Manual updates go out as written.
- **Webhook body:** `{"page": {"title", "url"}, "incident": {"id", "title"}, "update": {"status", "message", "createdAt"}}`. It is not signed, because subscribers have no shared secret.
- **Feed:** `GET /api/status/{slug}/feed` is an Atom feed of the page's incidents. Locked pages have none.

## 10. Docker label discovery

Containers opt in with labels:

| Label | Meaning |
|---|---|
| `warppulse.url` (required) | `https://…` for an HTTP check, `tcp://host:port` for a TCP check |
| `warppulse.name` | Monitor name. Default: the container name. |
| `warppulse.interval` | Seconds, 10–86400. Default: 60. |
| `warppulse.tags` | Comma-separated tags, so channels can route by tag |
| `warppulse.status-page` | Slug of a status page in the same workspace; the monitor is added to it |
| `warppulse.enable` | `false` skips the container |

- **Agents:** an agent with `WARPPULSE_DOCKER_SOCKET` sends `{"type":"discovered","containers":[{"Names","Labels"}]}` every minute. It includes only containers that have `warppulse.url`, only their `warppulse.*` labels, and at most 200 of them. The hub parses the labels itself, so agent input is validated on the engine.
- **The engine's own host:** this needs `WARPPULSE_DOCKER_SOCKET` and `WARPPULSE_DISCOVERY_ORG` (a workspace id or slug).
- **How monitors are written:** the engine writes `monitors` rows directly, with `managed = 1` and `discovered_key = "<source>/<container>"`. The source is `engine` or `agent:<agent id>`. An agent's monitors are assigned to that agent and get `container` set, so incident snapshots include its logs.
- **Change and removal:** a changed label bumps `updated_at`. A stopped container keeps its monitor, so a crash alerts; its monitor is deleted when the container is removed. Stopped one-off (`compose run`) containers and replaced Swarm tasks are ignored.
- **What stays separate:** dashboard and `warppulse.yaml` monitors (`discovered_key IS NULL`) are never touched, and `warppulse.yaml` ignores discovered monitors.
