package state

import (
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

var (
	now  = time.UnixMilli(1_700_000_000_000)
	ok   = check.Result{OK: true, LatencyMs: 20, Message: "HTTP 200"}
	slow = check.Result{OK: true, Degraded: true, LatencyMs: 900, Message: "slow"}
	bad  = check.Result{OK: false, LatencyMs: 5, Message: "HTTP 500"}
)

func TestNext(t *testing.T) {
	cases := []struct {
		name         string
		prev         store.State
		res          check.Result
		retries      int
		maint, open  bool
		wantStatus   string
		wantFailures int
		wantAction   Action
		wantSince    bool // since moves to now
	}{
		{"first ok", store.State{Status: "pending"}, ok, 2, false, false, "up", 0, None, true},
		{"stays up", store.State{Status: "up", Since: 1}, ok, 2, false, false, "up", 0, None, false},
		{"degraded", store.State{Status: "up", Since: 1}, slow, 2, false, false, "degraded", 0, None, true},
		{"first failure is a retry", store.State{Status: "up", Since: 1}, bad, 2, false, false, "up", 1, None, false},
		{"last retry still up", store.State{Status: "up", Since: 1, ConsecutiveFailures: 1}, bad, 2, false, false, "up", 2, None, false},
		{"retries exhausted opens", store.State{Status: "up", Since: 1, ConsecutiveFailures: 2}, bad, 2, false, false, "down", 3, Open, true},
		{"zero retries opens at once", store.State{Status: "up", Since: 1}, bad, 0, false, false, "down", 1, Open, true},
		{"already down with incident", store.State{Status: "down", Since: 1, ConsecutiveFailures: 5}, bad, 2, false, true, "down", 6, None, false},
		{"down without incident reopens", store.State{Status: "down", Since: 1, ConsecutiveFailures: 5}, bad, 2, false, false, "down", 6, Open, false},
		{"recovery resolves", store.State{Status: "down", Since: 1, ConsecutiveFailures: 5}, ok, 2, false, true, "up", 0, Resolve, true},
		{"maintenance suppresses", store.State{Status: "up", Since: 1, ConsecutiveFailures: 2}, bad, 2, true, false, "maintenance", 0, None, true},
		{"ok after maintenance", store.State{Status: "maintenance", Since: 1}, ok, 2, false, false, "up", 0, None, true},
		{"fail right after maintenance retries", store.State{Status: "maintenance", Since: 1}, bad, 1, false, false, "maintenance", 1, None, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, action := Next(Input{Prev: c.prev, Result: c.res, Retries: c.retries, InMaintenance: c.maint, IncidentOpen: c.open, Now: now})
			if got.Status != c.wantStatus || got.ConsecutiveFailures != c.wantFailures || action != c.wantAction {
				t.Fatalf("got %s/%d/%v", got.Status, got.ConsecutiveFailures, action)
			}
			if movedSince := got.Since == now.UnixMilli(); movedSince != c.wantSince {
				t.Fatalf("since moved=%v, want %v", movedSince, c.wantSince)
			}
			if got.LastCheckedAt != now.UnixMilli() || got.LastLatencyMs != c.res.LatencyMs || got.LastMessage != c.res.Message {
				t.Fatalf("last-check fields not recorded: %+v", got)
			}
		})
	}
}

func TestRetrying(t *testing.T) {
	cases := map[int]bool{0: false, 1: true, 2: true, 3: false}
	for failures, want := range cases {
		if got := Retrying(store.State{ConsecutiveFailures: failures}, 2); got != want {
			t.Errorf("failures=%d: got %v", failures, got)
		}
	}
}
