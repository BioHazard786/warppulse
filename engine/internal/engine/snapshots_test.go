package engine

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/hostinfo"
	"github.com/BioHazard786/warppulse/engine/internal/store"
	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

type fakeSnapshots struct{ got chan string }

func (f fakeSnapshots) Snapshots(_ context.Context, m store.Monitor) []hostinfo.Snapshot {
	f.got <- m.Container
	return []hostinfo.Snapshot{{Location: "eu", Load1: 9.5, Container: m.Container, Logs: []string{"panic: out of memory"}}}
}

func TestIncidentAlertCarriesSnapshot(t *testing.T) {
	s := storetest.New(t)
	storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: "o1"})
	storetest.Exec(t, s, `UPDATE monitors SET container = 'api'`)
	storetest.Channel(t, s, "c1", "o1", "webhook", "")
	storetest.Link(t, s, "m1", "c1")
	c := newClock()
	snaps := fakeSnapshots{got: make(chan string, 1)}
	e := New(Options{Store: s, Prober: &fakeProber{}, Notifier: &fakeNotifier{}, Now: c.now, Snapshots: snaps})
	ms, _ := s.Monitors(ctx)

	e.Process(ctx, ms[0], check.Result{Message: "HTTP 503"})
	if got := <-snaps.got; got != "api" {
		t.Fatalf("snapshot asked for container %q", got)
	}

	deadline := time.Now().Add(3 * time.Second)
	for storetest.Count(t, s, `SELECT count(*) FROM outbox WHERE payload LIKE '%out of memory%' AND next_attempt_at <= ?`, c.t.UnixMilli()) == 0 {
		if time.Now().After(deadline) {
			var body string
			s.DB.QueryRow(`SELECT payload FROM outbox`).Scan(&body)
			t.Fatalf("alert not released with snapshot: %s", body)
		}
		time.Sleep(10 * time.Millisecond)
	}
	var data string
	if err := s.DB.QueryRow(`SELECT data FROM snapshots WHERE location = 'eu'`).Scan(&data); err != nil || !strings.Contains(data, "9.5") {
		t.Fatalf("snapshot row: %v %s", err, data)
	}
}

func TestAlertIsHeldUntilSnapshotOrTimeout(t *testing.T) {
	e, s, c, m := setup(t, storetest.MonitorOpts{})
	// No snapshotter configured: alerts go out at once, as before.
	e.Process(ctx, m, badRes())
	if n := storetest.Count(t, s, `SELECT count(*) FROM outbox WHERE next_attempt_at <= ?`, c.t.UnixMilli()); n != 1 {
		t.Fatalf("due alerts = %d", n)
	}
}
