package store_test

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/discovery"
	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

func TestSyncDiscovered(t *testing.T) {
	s := storetest.New(t)
	org := storetest.Org(t, s, "o1")
	storetest.Agent(t, s, "a1", org, "eu", "h1")
	storetest.Exec(t, s, `INSERT INTO status_pages (id, organization_id, slug, title) VALUES ('p1','o1','acme','Acme')`)
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "hand", OrgID: org}) // made in the dashboard
	api := discovery.Monitor{Key: "api", Name: "api", Type: "http", Container: "api", Interval: 60,
		Config: json.RawMessage(`{"url":"https://api.example.com"}`), StatusPage: "acme", Tags: []string{"prod"}}
	t0 := time.UnixMilli(1_700_000_000_000)

	if err := s.SyncDiscovered(ctx, org, "agent:a1", "a1", []discovery.Monitor{api}, t0); err != nil {
		t.Fatal(err)
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM monitors WHERE discovered_key = 'agent:a1/api' AND managed = 1
		AND container = 'api' AND type = 'http' AND tags = '["prod"]'`); n != 1 {
		t.Fatal("discovered monitor not created")
	}
	ms, _ := s.Monitors(ctx)
	var created string
	for _, m := range ms {
		if m.Name == "api" {
			created = m.ID
			if len(m.AgentIDs) != 1 || m.AgentIDs[0] != "a1" {
				t.Fatalf("not assigned to its agent: %+v", m)
			}
		}
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM status_page_components WHERE status_page_id = 'p1' AND monitor_id = ?`, created); n != 1 {
		t.Fatal("not added to the status page")
	}

	// Unchanged labels: no write. Changed labels: updated_at moves so the scheduler reloads it.
	s.SyncDiscovered(ctx, org, "agent:a1", "a1", []discovery.Monitor{api}, t0.Add(time.Minute))
	if n := storetest.Count(t, s, `SELECT count(*) FROM monitors WHERE id = ? AND updated_at = ?`, created, t0.UnixMilli()); n != 1 {
		t.Fatal("unchanged monitor was rewritten")
	}
	api.Interval = 30
	s.SyncDiscovered(ctx, org, "agent:a1", "a1", []discovery.Monitor{api}, t0.Add(2*time.Minute))
	if n := storetest.Count(t, s, `SELECT count(*) FROM monitors WHERE id = ? AND interval_seconds = 30 AND updated_at > ?`, created, t0.UnixMilli()); n != 1 {
		t.Fatal("changed monitor not updated")
	}

	// Another source's monitors are untouched; a container that went away is removed.
	s.SyncDiscovered(ctx, org, "engine", "", []discovery.Monitor{{Key: "db", Name: "db", Type: "tcp", Interval: 60, Config: json.RawMessage(`{"host":"db","port":5432}`)}}, t0)
	s.SyncDiscovered(ctx, org, "agent:a1", "a1", nil, t0.Add(3*time.Minute))
	names := map[string]bool{}
	ms, _ = s.Monitors(ctx)
	for _, m := range ms {
		names[m.Name] = true
	}
	if names["api"] || !names["db"] || !names["mon-hand"] {
		t.Fatalf("after removal: %v", names)
	}
}
