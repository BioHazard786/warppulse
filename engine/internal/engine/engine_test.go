package engine

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/notify"
	"github.com/BioHazard786/warppulse/engine/internal/store"
	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

var ctx = context.Background()

type fakeProber struct {
	mu      sync.Mutex
	results []check.Result // consumed in order; the last one repeats
	calls   atomic.Int32
}

func (p *fakeProber) Run(context.Context, store.Monitor) check.Result {
	p.calls.Add(1)
	p.mu.Lock()
	defer p.mu.Unlock()
	r := p.results[0]
	if len(p.results) > 1 {
		p.results = p.results[1:]
	}
	return r
}

type fakeNotifier struct {
	mu     sync.Mutex
	sent   []notify.Message
	emails []string
	err    error
}

func (n *fakeNotifier) Send(_ context.Context, _ store.Channel, m notify.Message) error {
	n.mu.Lock()
	defer n.mu.Unlock()
	n.sent = append(n.sent, m)
	return n.err
}

func (n *fakeNotifier) PublicWebhook(_ context.Context, url string, _ []byte) error {
	n.mu.Lock()
	defer n.mu.Unlock()
	n.emails = append(n.emails, "webhook:"+url)
	return n.err
}

func (n *fakeNotifier) Email(_ context.Context, to []string, subject, _ string, _ map[string]string) error {
	n.mu.Lock()
	defer n.mu.Unlock()
	n.emails = append(n.emails, to[0]+":"+subject)
	return n.err
}

type clock struct{ t time.Time }

func (c *clock) now() time.Time          { return c.t }
func (c *clock) advance(d time.Duration) { c.t = c.t.Add(d) }
func newClock() *clock                   { return &clock{time.Date(2026, 3, 10, 12, 0, 0, 0, time.UTC)} }
func okRes() check.Result                { return check.Result{OK: true, LatencyMs: 20, Message: "HTTP 200"} }
func badRes() check.Result               { return check.Result{LatencyMs: 3, Message: "HTTP 503"} }

func setup(t *testing.T, opts storetest.MonitorOpts) (*Engine, *store.Store, *clock, store.Monitor) {
	t.Helper()
	s := storetest.New(t)
	storetest.Org(t, s, "o1")
	if opts.ID == "" {
		opts.ID = "m1"
	}
	opts.OrgID = "o1"
	storetest.Monitor(t, s, opts)
	storetest.Channel(t, s, "c1", "o1", "webhook", "")
	storetest.Link(t, s, opts.ID, "c1")
	c := newClock()
	storetest.Exec(t, s, `UPDATE monitors SET updated_at = ?`, c.t.UnixMilli())
	e := New(Options{Store: s, Prober: &fakeProber{results: []check.Result{okRes()}}, Notifier: &fakeNotifier{}, BaseURL: "https://pulse.example", Now: c.now})
	ms, _ := s.Monitors(ctx)
	return e, s, c, ms[0]
}

func outboxEvents(t *testing.T, s *store.Store) []string {
	t.Helper()
	rows, err := s.DB.Query(`SELECT payload FROM outbox ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var raw string
		rows.Scan(&raw)
		var m notify.Message
		json.Unmarshal([]byte(raw), &m)
		out = append(out, m.Event)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestProcessOpensAndResolvesIncident(t *testing.T) {
	e, s, c, m := setup(t, storetest.MonitorOpts{Retries: 1})

	e.Process(ctx, m, badRes()) // retry 1 of 1
	if n := storetest.Count(t, s, `SELECT count(*) FROM incidents`); n != 0 {
		t.Fatalf("incident opened during retries")
	}
	c.advance(10 * time.Second)
	e.Process(ctx, m, badRes()) // exhausted
	st, _ := s.LoadState(ctx, "m1")
	if st.Status != "down" {
		t.Fatalf("status %s", st.Status)
	}
	inc, _ := s.OpenIncidentFor(ctx, "m1")
	if inc == nil {
		t.Fatal("no incident")
	}
	if got := outboxEvents(t, s); len(got) != 1 || got[0] != "incident.opened" {
		t.Fatalf("outbox %v", got)
	}

	c.advance(time.Minute)
	e.Process(ctx, m, okRes())
	if inc, _ := s.OpenIncidentFor(ctx, "m1"); inc != nil {
		t.Fatal("incident not resolved")
	}
	if got := outboxEvents(t, s); len(got) != 2 || got[1] != "incident.resolved" {
		t.Fatalf("outbox %v", got)
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM results WHERE monitor_id='m1'`); n != 3 {
		t.Fatalf("results %d", n)
	}
	var payload string
	s.DB.QueryRow(`SELECT payload FROM outbox ORDER BY id LIMIT 1`).Scan(&payload)
	var msg notify.Message
	json.Unmarshal([]byte(payload), &msg)
	if msg.URL != "https://pulse.example/monitors/m1" || msg.MonitorName != "mon-m1" || msg.Body != "HTTP 503" {
		t.Fatalf("message %+v", msg)
	}
}

func TestProcessDuringMaintenanceStaysQuiet(t *testing.T) {
	e, s, c, m := setup(t, storetest.MonitorOpts{})
	storetest.Maintenance(t, s, "o1", c.t.Add(-time.Minute), c.t.Add(time.Hour), "none", "")
	e.Process(ctx, m, badRes())
	e.Process(ctx, m, badRes())
	st, _ := s.LoadState(ctx, "m1")
	if st.Status != "maintenance" || storetest.Count(t, s, `SELECT count(*) FROM outbox`) != 0 {
		t.Fatalf("state %+v", st)
	}
}

func TestReminderWhileUnacknowledged(t *testing.T) {
	e, s, c, m := setup(t, storetest.MonitorOpts{Remind: 5})
	e.Process(ctx, m, badRes())
	c.advance(4 * time.Minute)
	e.Process(ctx, m, badRes())
	if got := outboxEvents(t, s); len(got) != 1 {
		t.Fatalf("reminded too early: %v", got)
	}
	c.advance(2 * time.Minute)
	e.Process(ctx, m, badRes())
	if got := outboxEvents(t, s); len(got) != 2 || got[1] != "incident.reminder" {
		t.Fatalf("expected reminder: %v", got)
	}
	storetest.Exec(t, s, `UPDATE incidents SET status='acknowledged'`)
	c.advance(10 * time.Minute)
	e.Process(ctx, m, badRes())
	if got := outboxEvents(t, s); len(got) != 2 {
		t.Fatalf("acknowledged incident must not remind: %v", got)
	}
}

func TestDegradedDoesNotAlert(t *testing.T) {
	e, s, _, m := setup(t, storetest.MonitorOpts{})
	e.Process(ctx, m, check.Result{OK: true, Degraded: true, LatencyMs: 900, Message: "slow"})
	st, _ := s.LoadState(ctx, "m1")
	if st.Status != "degraded" || storetest.Count(t, s, `SELECT count(*) FROM outbox`) != 0 {
		t.Fatalf("state %+v", st)
	}
}

func TestProcessPublishesEvent(t *testing.T) {
	e, _, _, m := setup(t, storetest.MonitorOpts{})
	sub, cancel := e.Events.Subscribe()
	defer cancel()
	e.Process(ctx, m, okRes())
	select {
	case ev := <-sub:
		if ev.MonitorID != "m1" || ev.OrganizationID != "o1" || ev.Status != "up" || !ev.OK {
			t.Fatalf("event %+v", ev)
		}
	case <-time.After(time.Second):
		t.Fatal("no event")
	}
}

func TestPushHeartbeat(t *testing.T) {
	e, s, c, m := setup(t, storetest.MonitorOpts{Type: "push", PushToken: "tok", Interval: 60})
	if err := e.Push(ctx, "nope", true, ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown token: %v", err)
	}
	if err := e.Push(ctx, "tok", true, "backup done"); err != nil {
		t.Fatal(err)
	}
	if st, _ := s.LoadState(ctx, "m1"); st.Status != "up" || st.LastMessage != "backup done" {
		t.Fatalf("after push %+v", st)
	}
	c.advance(50 * time.Second)
	if r := e.probe(ctx, m); !r.OK {
		t.Fatalf("heartbeat still fresh: %+v", r)
	}
	c.advance(80 * time.Second)
	if r := e.probe(ctx, m); r.OK {
		t.Fatalf("missed heartbeat should fail: %+v", r)
	}
	if err := e.Push(ctx, "tok", false, "job crashed"); err != nil {
		t.Fatal(err)
	}
	if inc, _ := s.OpenIncidentFor(ctx, "m1"); inc == nil {
		t.Fatal("explicit down push should open an incident (retries=0)")
	}
}

func TestDeliverOutbox(t *testing.T) {
	e, s, c, _ := setup(t, storetest.MonitorOpts{})
	n := e.notifier.(*fakeNotifier)
	s.Enqueue(ctx, "notify", "c1", notify.Message{Event: "test", Title: "hi"}, c.t)
	s.Enqueue(ctx, "email", "", map[string]any{"to": []string{"a@x.com"}, "subject": "Invite", "body": "join"}, c.t)

	e.DeliverOutbox(ctx)
	if len(n.sent) != 1 || n.sent[0].Title != "hi" || len(n.emails) != 1 || n.emails[0] != "a@x.com:Invite" {
		t.Fatalf("sent %+v emails %v", n.sent, n.emails)
	}
	if storetest.Count(t, s, `SELECT count(*) FROM outbox WHERE result='sent'`) != 2 {
		t.Fatal("items not marked sent")
	}

	n.err = errors.New("receiver down")
	s.Enqueue(ctx, "notify", "c1", notify.Message{Event: "test", Title: "retry me"}, c.t)
	for range maxAttempts {
		e.DeliverOutbox(ctx)
		c.advance(2 * time.Hour)
	}
	var result, lastErr string
	s.DB.QueryRow(`SELECT result, last_error FROM outbox ORDER BY id DESC LIMIT 1`).Scan(&result, &lastErr)
	if result != "failed" || lastErr != "receiver down" {
		t.Fatalf("got %s %s", result, lastErr)
	}
}

func TestProcessIsAllOrNothing(t *testing.T) {
	e, s, _, m := setup(t, storetest.MonitorOpts{})
	storetest.Exec(t, s, `ALTER TABLE outbox RENAME TO outbox_gone`) // queuing the alert will fail
	e.Process(ctx, m, badRes())
	if n := storetest.Count(t, s, `SELECT count(*) FROM incidents`); n != 0 {
		t.Fatal("incident kept although its alert was never queued")
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM results`); n != 0 {
		t.Fatal("result kept from a failed processing")
	}
}

func TestProcessIgnoresCallerCancellation(t *testing.T) {
	e, s, _, m := setup(t, storetest.MonitorOpts{})
	cctx, cancel := context.WithCancel(ctx)
	cancel() // an edited monitor or an aborted "test now" request must not leave half a result
	e.Process(cctx, m, badRes())
	if st, _ := s.LoadState(ctx, "m1"); st.LastCheckedAt == 0 {
		t.Fatal("result not recorded")
	}
}

// blockingNotifier holds messages for channel "slow" until released.
type blockingNotifier struct {
	fakeNotifier
	release chan struct{}
}

func (n *blockingNotifier) Send(ctx context.Context, ch store.Channel, m notify.Message) error {
	if ch.ID == "slow" {
		<-n.release
	}
	return n.fakeNotifier.Send(ctx, ch, m)
}

func TestSlowChannelDoesNotDelayOthers(t *testing.T) {
	e, s, c, _ := setup(t, storetest.MonitorOpts{})
	storetest.Channel(t, s, "slow", "o1", "webhook", "")
	n := &blockingNotifier{release: make(chan struct{})}
	e.notifier = n
	s.Enqueue(ctx, "notify", "slow", notify.Message{Title: "stuck"}, c.t)
	s.Enqueue(ctx, "notify", "c1", notify.Message{Title: "fast"}, c.t)
	done := make(chan struct{})
	go func() { e.DeliverOutbox(ctx); close(done) }()
	waitFor(t, func() bool { n.mu.Lock(); defer n.mu.Unlock(); return len(n.sent) == 1 })
	close(n.release)
	<-done
	if n.sent[0].Title != "fast" || len(n.sent) != 2 {
		t.Fatalf("sent %+v", n.sent)
	}
}

func TestBackoff(t *testing.T) {
	if backoff(0) != 30*time.Second || backoff(3) != 4*time.Minute || backoff(20) != time.Hour {
		t.Fatalf("%v %v %v", backoff(0), backoff(3), backoff(20))
	}
}

func TestSchedulerRunsAndReloads(t *testing.T) {
	s := storetest.New(t)
	storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: "o1", Interval: 1})
	p := &fakeProber{results: []check.Result{okRes()}}
	e := New(Options{Store: s, Prober: p, Notifier: &fakeNotifier{}, Unit: 10 * time.Millisecond, SyncEvery: 20 * time.Millisecond})

	runCtx, stop := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() { e.Run(runCtx); close(done) }()
	defer func() { stop(); <-done }()

	waitFor(t, func() bool { return storetest.Count(t, s, `SELECT count(*) FROM results WHERE monitor_id='m1'`) >= 3 })

	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m2", OrgID: "o1", Interval: 1})
	waitFor(t, func() bool { return storetest.Count(t, s, `SELECT count(*) FROM results WHERE monitor_id='m2'`) >= 1 })

	storetest.Exec(t, s, `UPDATE monitors SET enabled = 0, updated_at = updated_at + 1 WHERE id = 'm1'`)
	time.Sleep(80 * time.Millisecond)
	before := storetest.Count(t, s, `SELECT count(*) FROM results WHERE monitor_id='m1'`)
	time.Sleep(100 * time.Millisecond)
	if after := storetest.Count(t, s, `SELECT count(*) FROM results WHERE monitor_id='m1'`); after != before {
		t.Fatalf("disabled monitor kept running: %d -> %d", before, after)
	}

	r, err := e.RunNow(ctx, "m2")
	if err != nil || !r.OK {
		t.Fatalf("RunNow %+v %v", r, err)
	}
	if _, err := e.RunNow(ctx, "m1"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("RunNow on disabled monitor: %v", err)
	}
}

// A daily check must not stay "pending" for up to a day after it is created or the engine restarts.
func TestFirstCheckDoesNotWaitAWholeInterval(t *testing.T) {
	s := storetest.New(t)
	storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: "o1", Interval: 86400})
	e := New(Options{Store: s, Prober: &fakeProber{results: []check.Result{okRes()}}, Notifier: &fakeNotifier{}, Unit: time.Millisecond, SyncEvery: 20 * time.Millisecond})

	runCtx, stop := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() { e.Run(runCtx); close(done) }()
	defer func() { stop(); <-done }()

	waitFor(t, func() bool { return storetest.Count(t, s, `SELECT count(*) FROM results WHERE monitor_id='m1'`) >= 1 })
}

func waitFor(t *testing.T, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("condition not met in time")
}

func TestProcessStoresEachLocation(t *testing.T) {
	e, s, _, m := setup(t, storetest.MonitorOpts{})
	e.Process(ctx, m, check.Result{OK: true, LatencyMs: 150, Locations: []check.LocationResult{
		{Location: "eu", OK: true, LatencyMs: 100}, {Location: "us", OK: true, LatencyMs: 200},
	}})
	if n := storetest.Count(t, s, `SELECT count(*) FROM location_results WHERE monitor_id = 'm1'`); n != 2 {
		t.Fatalf("location rows = %d", n)
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM results WHERE monitor_id = 'm1'`); n != 1 {
		t.Fatalf("combined rows = %d", n)
	}
}
