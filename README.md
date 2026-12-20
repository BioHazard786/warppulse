# Warppulse

Uptime monitoring for people who run things for other people. Every client gets a workspace, a status page on their own domain, and you get an alert that says what broke, not just that something did. Self-hosted, two small containers, one SQLite file.

## What it does

- **Checks everything.** HTTP, TCP, ping, DNS, TLS and domain expiry, SMTP, IMAP, PostgreSQL, MySQL, Redis, gRPC, WebSocket, and push heartbeats for the cron jobs you forgot about.
- **From more than one place.** Run the agent on any box, behind NAT or not. A monitor is down only when every location agrees, so one flaky route doesn't wake you up.
- **Tells you why.** An incident opens after retries fail, with the host's load, memory, disk and the container's last 25 log lines attached.
- **Bugs the right person.** Telegram, Discord, Slack, email, ntfy and signed webhooks, routed per monitor or tag. Nobody acknowledged it? It escalates.
- **Status pages clients can read.** Custom domains with automatic HTTPS, 90-day uptime, maintenance, subscribers, badge, JSON and Atom. They never show your internal hostnames.
- **Notices slow before down.** Opt a monitor in and get one alert when its p95 drifts far from its own baseline.
- **Monthly SLA reports** that print cleanly and can email themselves.
- **Config as code**, if clicking isn't your thing. Docker labels work too.

## Self-host

```bash
curl -fsSL https://raw.githubusercontent.com/BioHazard786/warppulse/main/docker-compose.yml -o docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/BioHazard786/warppulse/main/.env.example -o .env    # set the URL and three secrets
docker compose up -d
```

Put a reverse proxy in front, open `https://pulse.warplabs.info/setup` (your domain, not mine), create the admin account. Proxy configs, every setting, agents and backups are in [DEPLOY.md](DEPLOY.md).

For email alerts and invites, any SMTP server works. I recommend [Resend](https://resend.com): free tier, sends from your own domain, [five lines of `.env`](DEPLOY.md#email).

Coming from Uptime Kuma? **Monitors → Import from Kuma**. Monitors and notifications come along; whatever can't is listed.

## Use it from a terminal

```bash
curl -fsSL https://pulse.warplabs.info/install.sh | bash
# macOS:   brew tap BioHazard786/tap && brew install --cask warppulse
# Windows: scoop bucket add biohazard786 https://github.com/BioHazard786/scoop-bucket.git && scoop install biohazard786/warppulse
export WARPPULSE_URL=https://pulse.warplabs.info WARPPULSE_API_KEY=wpk_...

warppulse export > warppulse.yaml     # start from what you have
warppulse apply -f warppulse.yaml     # shows the plan, asks, applies
```

## Why trust it

- **Workspaces don't leak.** Every server call resolves the caller's workspace and role on the server. Tests cover it.
- **Secrets stay secret.** Tokens and secret headers are AES-256-GCM encrypted at rest and never sent back to the browser.
- **Invite-only**, with passkeys, optional two-factor and an audit log.
- **Locked-down containers.** Read-only, no capabilities, localhost ports only.

## Things it won't do

- Tell you it is down itself. Give an agent a [watchdog](DEPLOY.md#watchdog) and that one will.
- Attach PDFs to the monthly report. It links to the printable page.
- Scale out. One SQLite file, one engine. That's the feature.

## Hack on it

`web/` TanStack Start app, owns the schema · `engine/` Go scheduler, checks, alerts, agent and CLI · `protocol/` the [contracts](protocol/PROTOCOL.md) both sides test against · `deploy/` proxy samples.

You need Go 1.27 and Bun. Same `.env` as production: follow the [local development](DEPLOY.md#local-development) section, then `make dev-web` and `make dev-engine`. `make test` runs everything.

Releasing: push a `v*` tag. The images and the CLI binaries build themselves.

## Family

[WarpDrop](https://github.com/BioHazard786/warpdrop) moves files, [Warpstash](https://github.com/BioHazard786/warpstash) holds them, [Warpvault](https://github.com/BioHazard786/warpvault) keeps secrets. Warppulse tells you when any of them fall over.

[MIT](LICENSE)
