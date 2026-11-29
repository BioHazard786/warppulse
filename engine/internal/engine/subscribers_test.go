package engine

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

type queued struct {
	Kind    string
	Payload map[string]any
}

func queuedFor(t *testing.T, e *Engine) []queued {
	t.Helper()
	rows, err := e.store.DB.Query(`SELECT kind, payload FROM outbox WHERE kind != 'notify' ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []queued
	for rows.Next() {
		var q queued
		var raw string
		rows.Scan(&q.Kind, &raw)
		json.Unmarshal([]byte(raw), &q.Payload)
		out = append(out, q)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestAnnounceToSubscribers(t *testing.T) {
	e, s, c, m := setup(t, storetest.MonitorOpts{})
	storetest.Exec(t, s, `INSERT INTO status_pages (id, organization_id, slug, title) VALUES ('p1','o1','acme','Acme status')`)
	storetest.Exec(t, s, `INSERT INTO status_page_components (id, status_page_id, monitor_id, display_name) VALUES ('c1','p1','m1','Public API')`)
	storetest.Exec(t, s, `INSERT INTO subscribers (id, status_page_id, kind, target, token, confirmed_at) VALUES
		('s1','p1','email','ann@example.com','tok-ann', 1),
		('s2','p1','email','pending@example.com','tok-pending', NULL),
		('s3','p1','webhook','https://hooks.example.com/x','tok-hook', 1)`)

	e.Process(ctx, m, badRes()) // retries 0 → incident opens with an auto update
	e.AnnounceToSubscribers(ctx)

	got := queuedFor(t, e)
	if len(got) != 2 {
		t.Fatalf("want e-mail + webhook for confirmed subscribers only, got %+v", got)
	}
	mail, hook := got[0], got[1]
	raw, _ := json.Marshal(mail.Payload)
	text := string(raw)
	for _, want := range []string{"ann@example.com", "Acme status", "Public API outage", "We detected a problem",
		"https://pulse.example/status/acme", "https://pulse.example/api/subscribe/unsubscribe?token=tok-ann", "List-Unsubscribe-Post"} {
		if !strings.Contains(text, want) {
			t.Errorf("e-mail lacks %q: %s", want, text)
		}
	}
	if strings.Contains(text, "HTTP 503") || strings.Contains(text, "mon-m1") {
		t.Errorf("internal detail leaked to subscribers: %s", text)
	}
	if hook.Kind != "webhook" || hook.Payload["url"] != "https://hooks.example.com/x" {
		t.Fatalf("webhook %+v", hook)
	}

	// Each update is announced once.
	e.AnnounceToSubscribers(ctx)
	if n := len(queuedFor(t, e)); n != 2 {
		t.Fatalf("announced twice: %d", n)
	}

	// Manual updates on a page-level incident go out as written.
	storetest.Exec(t, s, `INSERT INTO incidents (id, organization_id, status_page_id, title, status, started_at) VALUES ('i2','o1','p1','Planned migration','open',?)`, c.t.UnixMilli())
	storetest.Exec(t, s, `INSERT INTO incident_updates (id, incident_id, source, status, message, created_at) VALUES ('u2','i2','manual','open','Moving to a new region',?)`, c.t.UnixMilli())
	e.AnnounceToSubscribers(ctx)
	got = queuedFor(t, e)
	raw, _ = json.Marshal(got[len(got)-2].Payload)
	if len(got) != 4 || !strings.Contains(string(raw), "Moving to a new region") || !strings.Contains(string(raw), "Planned migration") {
		t.Fatalf("manual update: %d %s", len(got), raw)
	}
}
