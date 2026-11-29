package store_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/store"
	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

var ctx = context.Background()

func TestCheckSchema(t *testing.T) {
	if err := storetest.Empty(t).CheckSchema(ctx); err == nil || !strings.Contains(err.Error(), "migrat") {
		t.Fatalf("empty db should ask for migrations, got %v", err)
	}
	if err := storetest.New(t).CheckSchema(ctx); err != nil {
		t.Fatal(err)
	}
}

func TestMonitorsLoadsEnabledOnly(t *testing.T) {
	s := storetest.New(t)
	org := storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: org, Tags: `["prod","api"]`, Retries: 3})
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m2", OrgID: org, Disabled: true})

	ms, err := s.Monitors(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(ms) != 1 || ms[0].ID != "m1" {
		t.Fatalf("got %+v", ms)
	}
	m := ms[0]
	if m.OrgID != "o1" || m.Retries != 3 || m.IntervalSeconds != 60 || len(m.Tags) != 2 || m.Tags[1] != "api" {
		t.Fatalf("bad fields %+v", m)
	}
	if m.UpdatedAt == 0 || string(m.Config) != `{"url":"http://example.invalid"}` {
		t.Fatalf("bad config/updatedAt %+v", m)
	}
}

func TestMonitorByPushToken(t *testing.T) {
	s := storetest.New(t)
	org := storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "p1", OrgID: org, Type: "push", PushToken: "tok"})
	m, err := s.MonitorByPushToken(ctx, "tok")
	if err != nil || m.ID != "p1" {
		t.Fatalf("got %+v %v", m, err)
	}
	if _, err := s.MonitorByPushToken(ctx, "nope"); err == nil {
		t.Fatal("expected not found")
	}
}

func TestStateRoundTripAndResults(t *testing.T) {
	s := storetest.New(t)
	org := storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: org})

	st, err := s.LoadState(ctx, "m1")
	if err != nil || st.Status != "pending" {
		t.Fatalf("default state %+v %v", st, err)
	}
	now := time.UnixMilli(1_700_000_000_000)
	want := store.State{Status: "down", ConsecutiveFailures: 3, Since: now.UnixMilli(), LastCheckedAt: now.UnixMilli(), LastLatencyMs: 12, LastMessage: "boom"}
	if err := s.SaveState(ctx, "m1", want); err != nil {
		t.Fatal(err)
	}
	got, _ := s.LoadState(ctx, "m1")
	if got != want {
		t.Fatalf("got %+v want %+v", got, want)
	}

	if err := s.InsertResult(ctx, "m1", now, false, 12, "boom"); err != nil {
		t.Fatal(err)
	}
	if err := s.InsertResult(ctx, "m1", now.Add(time.Second), true, 9, ""); err != nil {
		t.Fatal(err)
	}
	last, err := s.LastOKAt(ctx, "m1")
	if err != nil || last != now.Add(time.Second).UnixMilli() {
		t.Fatalf("LastOKAt %d %v", last, err)
	}
}

func TestIncidentLifecycle(t *testing.T) {
	s := storetest.New(t)
	org := storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: org})
	now := time.UnixMilli(1_700_000_000_000)

	if inc, _ := s.OpenIncidentFor(ctx, "m1"); inc != nil {
		t.Fatal("no incident expected yet")
	}
	id, err := s.OpenIncident(ctx, "o1", "m1", "mon-m1 is down", "connection refused", now)
	if err != nil {
		t.Fatal(err)
	}
	inc, err := s.OpenIncidentFor(ctx, "m1")
	if err != nil || inc == nil || inc.ID != id || inc.Status != "open" || inc.LastNotifiedAt != now.UnixMilli() {
		t.Fatalf("open incident %+v %v", inc, err)
	}
	if err := s.MarkNotified(ctx, id, now.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err := s.ResolveIncident(ctx, id, "recovered", now.Add(2*time.Hour)); err != nil {
		t.Fatal(err)
	}
	if inc, _ := s.OpenIncidentFor(ctx, "m1"); inc != nil {
		t.Fatalf("resolved incident still open: %+v", inc)
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM incident_updates WHERE incident_id = ? AND source = 'auto'`, id); n != 2 {
		t.Fatalf("want 2 auto updates, got %d", n)
	}
}

func TestAcknowledgedIncidentStillCountsAsOpen(t *testing.T) {
	s := storetest.New(t)
	org := storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: org})
	id, _ := s.OpenIncident(ctx, "o1", "m1", "down", "x", time.Now())
	storetest.Exec(t, s, `UPDATE incidents SET status = 'acknowledged' WHERE id = ?`, id)
	inc, _ := s.OpenIncidentFor(ctx, "m1")
	if inc == nil || inc.Status != "acknowledged" {
		t.Fatalf("got %+v", inc)
	}
}

func TestChannelsFor(t *testing.T) {
	s := storetest.New(t)
	storetest.Org(t, s, "o1")
	storetest.Org(t, s, "o2")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: "o1", Tags: `["prod"]`})
	storetest.Channel(t, s, "linked", "o1", "webhook", "")
	storetest.Channel(t, s, "bytag", "o1", "discord", `["prod"]`)
	storetest.Channel(t, s, "all", "o1", "slack", `["*"]`)
	storetest.Channel(t, s, "othertag", "o1", "slack", `["staging"]`)
	storetest.Channel(t, s, "otherorg", "o2", "slack", `["*"]`)
	storetest.Link(t, s, "m1", "linked")

	ms, _ := s.Monitors(ctx)
	chs, err := s.ChannelsFor(ctx, ms[0])
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]bool{}
	for _, c := range chs {
		got[c.ID] = true
	}
	if len(got) != 3 || !got["linked"] || !got["bytag"] || !got["all"] {
		t.Fatalf("got %v", got)
	}
}

func TestOutboxQueue(t *testing.T) {
	s := storetest.New(t)
	storetest.Org(t, s, "o1")
	storetest.Channel(t, s, "c1", "o1", "webhook", "")
	now := time.UnixMilli(1_700_000_000_000)

	if err := s.Enqueue(ctx, "notify", "c1", map[string]any{"title": "hi"}, now); err != nil {
		t.Fatal(err)
	}
	if err := s.Enqueue(ctx, "notify", "c1", map[string]any{"title": "later"}, now.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	due, err := s.DueOutbox(ctx, now, 10)
	if err != nil || len(due) != 1 || due[0].ChannelID != "c1" || due[0].Kind != "notify" || !strings.Contains(string(due[0].Payload), "hi") {
		t.Fatalf("due %+v %v", due, err)
	}
	if err := s.RetryOutbox(ctx, due[0].ID, "timeout", now.Add(time.Minute)); err != nil {
		t.Fatal(err)
	}
	if due, _ := s.DueOutbox(ctx, now, 10); len(due) != 0 {
		t.Fatalf("retried item should wait, got %+v", due)
	}
	due, _ = s.DueOutbox(ctx, now.Add(time.Minute), 10)
	if len(due) != 1 || due[0].Attempts != 1 {
		t.Fatalf("after backoff %+v", due)
	}
	if err := s.FinishOutbox(ctx, due[0].ID, "sent", ""); err != nil {
		t.Fatal(err)
	}
	if due, _ := s.DueOutbox(ctx, now.Add(2*time.Hour), 10); len(due) != 1 || !strings.Contains(string(due[0].Payload), "later") {
		t.Fatalf("only the later item should remain, got %+v", due)
	}
}

func TestInMaintenance(t *testing.T) {
	s := storetest.New(t)
	storetest.Org(t, s, "o1")
	base := time.Date(2026, 1, 5, 2, 0, 0, 0, time.UTC) // a Monday, 02:00
	storetest.Maintenance(t, s, "o1", base, base.Add(time.Hour), "none", `["m1"]`)

	cases := []struct {
		name    string
		monitor string
		at      time.Time
		want    bool
	}{
		{"inside, listed monitor", "m1", base.Add(30 * time.Minute), true},
		{"inside, other monitor", "m2", base.Add(30 * time.Minute), false},
		{"before", "m1", base.Add(-time.Minute), false},
		{"at end (exclusive)", "m1", base.Add(time.Hour), false},
	}
	for _, c := range cases {
		got, err := s.InMaintenance(ctx, "o1", c.monitor, c.at)
		if err != nil || got != c.want {
			t.Errorf("%s: got %v %v", c.name, got, err)
		}
	}
}

func TestWindowActiveRepeats(t *testing.T) {
	start := time.Date(2026, 1, 5, 2, 0, 0, 0, time.UTC).UnixMilli()
	end := start + time.Hour.Milliseconds()
	day := 24 * time.Hour
	cases := []struct {
		repeat string
		offset time.Duration
		want   bool
	}{
		{"daily", day + 10*time.Minute, true},
		{"daily", day + 2*time.Hour, false},
		{"weekly", 7*day + 10*time.Minute, true},
		{"weekly", day + 10*time.Minute, false},
		{"none", day + 10*time.Minute, false},
		{"daily", -day + 10*time.Minute, false}, // repeats only after the first start
	}
	for _, c := range cases {
		at := time.UnixMilli(start).Add(c.offset)
		if got := store.WindowActive(start, end, c.repeat, at); got != c.want {
			t.Errorf("%s %v: got %v", c.repeat, c.offset, got)
		}
	}
}
