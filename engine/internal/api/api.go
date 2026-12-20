// Package api is the engine's HTTP surface: public /push, /healthz and /agent/ws, and
// /internal/* + /metrics for the web app, guarded by WARPPULSE_INTERNAL_KEY.
package api

import (
	"cmp"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/agenthub"
	"github.com/BioHazard786/warppulse/engine/internal/engine"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

type Config struct {
	Engine      *engine.Engine
	Store       *store.Store
	InternalKey string
	Agents      *agenthub.Hub // remote probes; authenticates with agent tokens, not InternalKey
	Log         *slog.Logger  // default slog.Default()
}

func (c Config) log() *slog.Logger { return cmp.Or(c.Log, slog.Default()) }

func NewRouter(c Config) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", c.healthz)
	mux.HandleFunc("GET /push/{token}", c.push)
	mux.HandleFunc("POST /push/{token}", c.push)
	mux.Handle("GET /agent/ws", c.Agents)
	mux.HandleFunc("POST /internal/run/{id}", c.internal(c.runNow))
	mux.HandleFunc("GET /internal/agents/{id}/snapshot", c.internal(c.agentSnapshot))
	mux.HandleFunc("GET /internal/events", c.internal(c.events))
	mux.HandleFunc("GET /metrics", c.internal(c.metrics))
	return mux
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func (c Config) internal(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		got := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if c.InternalKey == "" || subtle.ConstantTimeCompare([]byte(got), []byte(c.InternalKey)) != 1 {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "unauthorized"})
			return
		}
		next(w, r)
	}
}

func (c Config) healthz(w http.ResponseWriter, r *http.Request) {
	if err := c.Store.DB.PingContext(r.Context()); err != nil {
		c.log().Error("health check: database unavailable", "error", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "database unavailable"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// push accepts heartbeats: /push/{token}?status=up|down&msg=...
func (c Config) push(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	if status != "" && status != "up" && status != "down" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "status must be up or down"})
		return
	}
	msg := r.URL.Query().Get("msg")
	if len(msg) > 500 {
		msg = msg[:500]
	}
	err := c.Engine.Push(r.Context(), r.PathValue("token"), status != "down", msg)
	if errors.Is(err, engine.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown push token"})
		return
	}
	if err != nil { // /push is public: keep internals out of the response
		c.log().Error("recording heartbeat failed", "error", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (c Config) runNow(w http.ResponseWriter, r *http.Request) {
	res, err := c.Engine.RunNow(r.Context(), r.PathValue("id"))
	if errors.Is(err, engine.ErrNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok": res.OK, "degraded": res.Degraded, "latencyMs": res.LatencyMs, "message": res.Message,
	})
}

// agentSnapshot asks a connected agent for its host's load, CPU, memory and disk right now.
func (c Config) agentSnapshot(w http.ResponseWriter, r *http.Request) {
	s, err := c.Agents.Snapshot(r.Context(), r.PathValue("id"), "")
	if errors.Is(err, agenthub.ErrOffline) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, s)
}

// events streams one organization's live results. The web app authorises the
// viewer and passes their active org; the engine itself has no notion of users.
func (c Config) events(w http.ResponseWriter, r *http.Request) {
	org := r.URL.Query().Get("org")
	if org == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "org is required"})
		return
	}
	// ResponseController reaches Flush through wrappers such as the access log.
	flusher := http.NewResponseController(w)
	sub, cancel := c.Engine.Events.Subscribe()
	defer cancel()
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no") // stop nginx-style proxies from holding events back
	fmt.Fprint(w, ": connected\n\n")
	if err := flusher.Flush(); err != nil {
		c.log().Error("live events: streaming unsupported", "error", err)
		return
	}
	// Well under the 10 s after which the web app's server (Bun) drops a silent connection.
	keepalive := time.NewTicker(5 * time.Second)
	defer keepalive.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-keepalive.C:
			fmt.Fprint(w, ": ping\n\n")
			flusher.Flush()
		case ev := <-sub:
			if ev.OrganizationID != org {
				continue
			}
			raw, _ := json.Marshal(ev)
			fmt.Fprintf(w, "data: %s\n\n", raw)
			flusher.Flush()
		}
	}
}

func (c Config) metrics(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	w.Header().Set("Content-Type", "text/plain; version=0.0.4")
	fmt.Fprintln(w, "# HELP warppulse_monitors Enabled monitors by current status.")
	fmt.Fprintln(w, "# TYPE warppulse_monitors gauge")
	rows, err := c.Store.DB.QueryContext(ctx, `SELECT coalesce(s.status, 'pending'), count(*) FROM monitors m
		LEFT JOIN monitor_state s ON s.monitor_id = m.id WHERE m.enabled = 1 GROUP BY 1 ORDER BY 1`)
	if err == nil {
		for rows.Next() {
			var status string
			var n int
			if rows.Scan(&status, &n) == nil {
				fmt.Fprintf(w, "warppulse_monitors{status=%q} %d\n", status, n)
			}
		}
		rows.Close()
		err = rows.Err()
	}
	if err != nil {
		c.log().Error("metrics: counting monitors failed", "error", err)
	}
	gauges := []struct{ name, help, q string }{
		{"warppulse_incidents_open", "Unresolved incidents.", `SELECT count(*) FROM incidents WHERE status != 'resolved'`},
		{"warppulse_outbox_pending", "Notifications waiting to be delivered.", `SELECT count(*) FROM outbox WHERE result IS NULL`},
		{"warppulse_outbox_failed", "Notifications given up on (kept 7 days).", `SELECT count(*) FROM outbox WHERE result = 'failed'`},
	}
	for _, g := range gauges {
		var n int
		if c.Store.DB.QueryRowContext(ctx, g.q).Scan(&n) == nil {
			fmt.Fprintf(w, "# HELP %s %s\n# TYPE %s gauge\n%s %d\n", g.name, g.help, g.name, g.name, n)
		}
	}
}
