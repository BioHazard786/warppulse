# Deploying Warppulse

Two containers share one SQLite file. You bring a reverse proxy (Caddy or Nginx) for HTTPS.

## The stack

| Service | Bound to | What it is |
|---|---|---|
| `web` | `127.0.0.1:3000` | Dashboard, sign-in, status pages, API. Owns the database schema and migrates it on start. |
| `engine` | `127.0.0.1:8080` | Runs checks, opens incidents, delivers every alert and email. Has no users. |

```
proxy ──► web      everything else
      └─► engine   /push/*  and  /agent/ws
          both     /data/warppulse.db (WAL) on the `data` volume
```

Nothing binds a public port. Change the host ports with `WARPPULSE_PORT` and `WARPPULSE_ENGINE_PORT`.

**Why does the engine have its own port?** Cron heartbeats (`/push/*`) and agents (`/agent/ws`) talk to it directly, so they keep working while the dashboard restarts. Your users only ever see one domain.

## Prerequisites

1. A server with Docker and Docker Compose.
2. A domain pointing at it. This guide uses `pulse.warplabs.info`.
3. Caddy or Nginx on the host, serving 443.

## 1. Run it

```bash
mkdir warppulse && cd warppulse
curl -fsSL https://raw.githubusercontent.com/BioHazard786/warppulse/main/docker-compose.yml -o docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/BioHazard786/warppulse/main/.env.example -o .env
openssl rand -base64 32     # run three times, one per secret
```

Set these in `.env`: `WARPPULSE_BASE_URL`, `WARPPULSE_AUTH_SECRET`, `WARPPULSE_SECRET_KEY`, `WARPPULSE_INTERNAL_KEY`, and `WARPPULSE_SETUP_TOKEN` (any password; it stops a stranger from claiming the instance first).

```bash
docker compose up -d
curl -s http://127.0.0.1:3000/api/healthz
curl -s http://127.0.0.1:8080/healthz
docker compose ps                               # both "healthy"
```

To pin a release instead of `latest`, set `WARPPULSE_VERSION=v1.2.0` in `.env`. To run your own changes, clone the repository and run `make up`, which builds the images under the local tag `dev`.

> **Back up `WARPPULSE_SECRET_KEY`.** It encrypts every stored token. Lose or change it and you re-enter them all.

## 2. Hook up your proxy

### Caddy (recommended)

Use [`deploy/Caddyfile.sample`](deploy/Caddyfile.sample): change the domain (and the ports, if you changed them), then reload Caddy. It also issues certificates on demand for client status page domains, and only for domains you configured.

### Nginx

Use [`deploy/nginx.conf.sample`](deploy/nginx.conf.sample): change the domain, add certificate paths, then `nginx -t && systemctl reload nginx`. Client domains need their own `server` block and certificate.

### Anything else

- `/push/*` and `/agent/ws` go to the engine (`/agent/ws` with WebSocket upgrade), everything else to web.
- Don't buffer responses from web: live updates are a server-sent event stream.
- Pass `Host`, and **overwrite** `X-Forwarded-For` with the real client address. Passcode and subscribe rate limits use its first entry, so a client must not be able to choose it.

## 3. First sign-in

Open `https://pulse.warplabs.info/setup`, create the admin account and first workspace, and enter the setup token. After that, sign-up is invite-only.

| Role | Can |
|---|---|
| `owner` | Everything |
| `admin` | Everything except deleting the workspace |
| `editor` | Monitors, channels, status pages, incidents, maintenance |
| `viewer` | Read-only, including channels and the audit log |
| `client` | Read-only: monitors, incidents, status pages. No channels, audit log or host snapshots. |

## 4. Alerts

### Email

Set `WARPPULSE_SMTP_HOST`, `_PORT`, `_USERNAME`, `_PASSWORD` and `_FROM`, then `docker compose up -d`. Port `465` uses TLS; other ports upgrade with STARTTLS when the server offers it. `_FROM` is a bare address. Quote passwords that contain `$` or `#`: `WARPPULSE_SMTP_PASSWORD='pa$$word'`.

**Recommended: [Resend](https://resend.com).** The free plan (100 emails a day, 3,000 a month) covers a small instance.

1. Add your domain in Resend, create the DNS records it shows, and wait for **Verified**.
2. Create an API key with sending access only.
3. In `.env`:
   ```
   WARPPULSE_SMTP_HOST=smtp.resend.com
   WARPPULSE_SMTP_PORT=587
   WARPPULSE_SMTP_USERNAME=resend
   WARPPULSE_SMTP_PASSWORD=re_...
   WARPPULSE_SMTP_FROM=pulse@warplabs.info
   ```

Any other SMTP provider works the same way. Gmail, for testing: `smtp.gmail.com`, `587`, your address as username and `_FROM`, and an [app password](https://myaccount.google.com/apppasswords).

Email also carries invitations, status page subscriptions and monthly reports.

### Telegram

1. Message [@BotFather](https://t.me/BotFather), `/newbot`, copy the token.
2. Send your bot any message (or add it to a group and write there), then open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat.id`. Group ids are negative.
3. Add a Telegram channel on **Channels**, paste both, press **Test**.

### Discord, Slack, ntfy, webhooks

Added the same way on the **Channels** page. Webhooks are signed with `X-Warppulse-Signature`; see [PROTOCOL.md](protocol/PROTOCOL.md#4-notification-message--webhook-body-fixtureswebhook-signaturejson).

### Routing

A channel takes monitors directly or by tag. "Escalate after N minutes" alerts it only if the incident is still unacknowledged by then. Resolve notices go to everyone who was alerted. Failed deliveries retry with backoff.

## 5. Settings

One file, `.env`, for Compose, the web app and the engine. Apply changes with `docker compose up -d`.

| Variable | Default | What it does |
|---|---|---|
| `WARPPULSE_BASE_URL` | required | Public dashboard URL: cookies, passkeys, and links in alerts and emails. Passkeys stop working if its domain changes. |
| `WARPPULSE_AUTH_SECRET` | required | Signs sessions. Changing it signs everyone out. |
| `WARPPULSE_SECRET_KEY` | required | Encrypts stored tokens and secret headers. Don't lose it. |
| `WARPPULSE_INTERNAL_KEY` | required | Guards the engine's internal API and `/metrics` |
| `WARPPULSE_SETUP_TOKEN` | empty | Asked for on `/setup` |
| `WARPPULSE_PORT` | `3000` | Host port of web |
| `WARPPULSE_ENGINE_PORT` | `8080` | Host port of the engine |
| `WARPPULSE_PUSH_URL` | base URL | Origin shown in heartbeat URLs |
| `WARPPULSE_VERSION` | `latest` | Image tag, e.g. `v1.0.0` |
| `WARPPULSE_SMTP_HOST`, `_USERNAME`, `_PASSWORD`, `_FROM` | empty | Email is off until host and from are set |
| `WARPPULSE_SMTP_PORT` | `587` | |
| `WARPPULSE_BLOCK_PRIVATE_TARGETS` | `false` | Refuse checks and channel webhooks to private, loopback and link-local addresses, re-checked at connect time. Set it if you don't fully trust your users. Also works on agents. |
| `WARPPULSE_RAW_RETENTION_DAYS` | `30` | Days of raw results |
| `WARPPULSE_MAX_CONCURRENT_CHECKS` | `64` | |
| `WARPPULSE_MONTHLY_REPORTS` | `false` | Email last month's SLA summary on the 1st |
| `WARPPULSE_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |
| `WARPPULSE_LOG_FORMAT` | `text` | `text`, `logfmt`, `json` |
| `WARPPULSE_DOCKER_SOCKET` | empty | Container logs and discovery, [below](#docker) |
| `WARPPULSE_DISCOVERY_ORG` | empty | Workspace slug for discovered containers |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `_HEADERS` | empty | Push metrics, [below](#metrics) |

## 6. Client status pages on their own domain

Set the domain on the status page, then have the client CNAME `status.client.com` to `pulse.warplabs.info`. With the Caddy sample the certificate appears on the first visit. The page is served at `/`, so drop any `redir / /status` line from a Caddyfile older than v1.2.0. Passcodes are hashed, and attempts are rate-limited.

## 7. Agents

On **Agents**, add one and run the `docker run` command it shows on the probe host. It dials out to `wss://pulse.warplabs.info/agent/ws`, so it works behind NAT. Then tick its location on a monitor. The token is shown once.

| Agent variable | Default | What it does |
|---|---|---|
| `WARPPULSE_HUB_URL` | required | `wss://pulse.warplabs.info/agent/ws` |
| `WARPPULSE_AGENT_TOKEN` | required | Shown when you add the agent |
| `WARPPULSE_AGENT_NAME` | hostname | Name used in watchdog alerts |
| `WARPPULSE_WATCHDOG` | empty | Channel as JSON, below |
| `WARPPULSE_WATCHDOG_AFTER` | `2m` | Silence before it alerts |
| `WARPPULSE_DOCKER_SOCKET`, `WARPPULSE_BLOCK_PRIVATE_TARGETS`, `WARPPULSE_LOG_LEVEL`, `WARPPULSE_LOG_FORMAT` | | Same as the engine |

### Watchdog

The engine can't report its own outage, so let an agent do it:

```
WARPPULSE_WATCHDOG={"type":"telegram","botToken":"...","chatId":"..."}
WARPPULSE_WATCHDOG={"type":"ntfy","topic":"ops"}
WARPPULSE_WATCHDOG={"type":"slack","webhookUrl":"https://hooks.slack.com/..."}
```

Pick one. It sends an all-clear when the engine is back.

## 8. Docker

The socket is optional and **root-equivalent on the host**. Warppulse only lists containers and reads their logs through it.

To enable it on the engine: set `WARPPULSE_DOCKER_SOCKET=/var/run/docker.sock`, then uncomment the mount and `group_add` in `docker-compose.yml`, with the group id from `stat -c %g /var/run/docker.sock`.

- **Snapshots:** if a monitor names a container, its last 25 log lines join the incident. Without the socket you still get host metrics. Clients never see snapshots.
- **Discovery:** set `WARPPULSE_DISCOVERY_ORG` and label containers. Their monitors are read-only. A stopped container keeps its monitor and alerts; removing the container removes the monitor.

```yaml
labels:
  warppulse.url: https://api.example.com/health   # or tcp://db:5432
  warppulse.interval: "30"
  warppulse.status-page: acme                     # optional
```

All labels: [PROTOCOL.md](protocol/PROTOCOL.md#10-docker-label-discovery).

## 9. Config as code

Install the CLI (Linux, macOS, Windows via Git Bash). Your own server serves the script too:

```bash
curl -fsSL https://pulse.warplabs.info/install.sh | bash     # WARPPULSE_VERSION=1.0.0 pins a release
```

It downloads from GitHub releases and verifies the checksum. Then create a key on **API keys** and use it as in the [README](README.md#use-it-from-a-terminal). Monitors from the file are read-only in the dashboard. Format: [PROTOCOL.md](protocol/PROTOCOL.md#8-web-api-apiv1-and-warppulseyaml).

## 10. Metrics

```bash
curl -H "Authorization: Bearer $WARPPULSE_INTERNAL_KEY" http://127.0.0.1:8080/metrics
```

With `OTEL_EXPORTER_OTLP_ENDPOINT` set, the engine pushes `warppulse.monitor.up`, `.latency` and `.status` over OTLP/HTTP every minute.

## 11. Backups

Everything is in one SQLite file. For a consistent copy while running:

```bash
docker compose exec web bun -e "new (require('bun:sqlite').Database)('/data/warppulse.db').run(\"VACUUM INTO '/data/backup.db'\")"
docker compose cp web:/data/backup.db ./warppulse-$(date +%F).db
docker compose exec web rm /data/backup.db
```

Keep it with your `.env`. To restore:

```bash
docker compose down
docker compose run --rm -T --no-deps web sh -c \
  'rm -f /data/warppulse.db-wal /data/warppulse.db-shm && cat > /data/warppulse.db' < warppulse-2026-01-31.db
docker compose up -d
```

## 12. Updating

```bash
docker compose pull && docker compose up -d
```

Migrations run when web starts; the engine waits for it. Take a backup first.

## Local development

Go 1.27 and Bun. The same `.env` at the repository root serves both processes.

```bash
cp .env.example .env
cd web && bun install && cd ..
```

Set the three secrets, and:

```
WARPPULSE_BASE_URL=http://localhost:3000
WARPPULSE_PUSH_URL=http://localhost:8080
WARPPULSE_DB_PATH=../data/warppulse.db
```

Then, in two terminals, `make dev-web` and `make dev-engine`. `cd web && bun run db:seed` adds demo data. After editing `web/src/db/schema.ts`, run `bun run db:generate`, then `make test-engine`: the engine tests apply the new SQL.

## Troubleshooting

- **`port is already allocated`**: set `WARPPULSE_PORT` or `WARPPULSE_ENGINE_PORT` to something free.
- **`config: ... WARPPULSE_SECRET_KEY` and the engine exits**: a required setting is empty. It lists every problem at once.
- **Sign-in does nothing, or "Invalid origin"**: `WARPPULSE_BASE_URL` must match the address in your browser exactly.
- **The dashboard doesn't update live**: your proxy buffers responses.
- **Agent won't connect**: `/agent/ws` must reach the engine with the upgrade headers.
- **Heartbeats 404**: `/push/*` is going to web instead of the engine.
- **Email doesn't arrive**: press **Test** on the channel; the server's error appears below it.
- **Permission denied on the Docker socket**: `group_add` is missing or wrong.
- **Ping monitors fail in Docker**: keep the `sysctls` line in `docker-compose.yml`.
- **Logs**: `docker compose logs -f engine web`. `WARPPULSE_LOG_LEVEL=debug` adds every request.
