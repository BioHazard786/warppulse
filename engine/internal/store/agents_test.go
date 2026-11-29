package store_test

import (
	"slices"
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

func TestMonitorsCarryTheirAgents(t *testing.T) {
	s := storetest.New(t)
	org := storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: org})
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m2", OrgID: org})
	storetest.Agent(t, s, "a1", org, "eu", "h1", "m1")
	storetest.Agent(t, s, "a2", org, "us", "h2", "m1")

	ms, err := s.Monitors(ctx)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string][]string{}
	for _, m := range ms {
		slices.Sort(m.AgentIDs)
		got[m.ID] = m.AgentIDs
	}
	if !slices.Equal(got["m1"], []string{"a1", "a2"}) || len(got["m2"]) != 0 {
		t.Fatalf("got %v", got)
	}
}

func TestAgentByTokenHashAndTouch(t *testing.T) {
	s := storetest.New(t)
	org := storetest.Org(t, s, "o1")
	storetest.Agent(t, s, "a1", org, "eu-west", "hash1")

	a, err := s.AgentByTokenHash(ctx, "hash1")
	if err != nil || a.ID != "a1" || a.OrgID != "o1" || a.Location != "eu-west" || a.Name != "agent-a1" {
		t.Fatalf("got %+v %v", a, err)
	}
	if _, err := s.AgentByTokenHash(ctx, "nope"); err == nil {
		t.Fatal("unknown hash must fail")
	}

	now := time.UnixMilli(1_700_000_000_000)
	if ok, err := s.TouchAgent(ctx, "a1", now); err != nil || !ok {
		t.Fatalf("touch: %v %v", ok, err)
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM agents WHERE last_seen_at = ?`, now.UnixMilli()); n != 1 {
		t.Fatal("last_seen_at not written")
	}
	// A deleted agent reports false so the hub can drop its connection.
	storetest.Exec(t, s, `DELETE FROM agents WHERE id = 'a1'`)
	if ok, err := s.TouchAgent(ctx, "a1", now); err != nil || ok {
		t.Fatalf("touch deleted: %v %v", ok, err)
	}
}
