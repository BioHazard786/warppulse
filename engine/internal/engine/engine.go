// Package engine schedules checks, turns results into incidents and notifications,
// and keeps the shared database tidy.
package engine

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"strings"
	"sync"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/discovery"
	"github.com/BioHazard786/warppulse/engine/internal/hostinfo"
	"github.com/BioHazard786/warppulse/engine/internal/notify"
	"github.com/BioHazard786/warppulse/engine/internal/state"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

var ErrNotFound = errors.New("monitor not found or disabled")

type Prober interface {
	Run(ctx context.Context, m store.Monitor) check.Result
}

type Notifier interface {
	Send(ctx context.Context, ch store.Channel, m notify.Message) error
	Email(ctx context.Context, to []string, subject, body string, headers map[string]string) error
	PublicWebhook(ctx context.Context, url string, body []byte) error
}

// Snapshotter captures host metrics and container logs for a monitor's hosts.
type Snapshotter interface {
	Snapshots(ctx context.Context, m store.Monitor) []hostinfo.Snapshot
}

// snapshotWait is how long an incident alert waits for its snapshot before going out without it.
const snapshotWait = 8 * time.Second

type Options struct {
	Snapshots Snapshotter // optional: "why it died" data attached to incident alerts
	// Optional Docker label discovery on the engine's host, into DiscoveryOrg (id or slug).
	Discover     func(context.Context) ([]discovery.Container, error)
	DiscoveryOrg string
	// MonthlyReports e-mails each workspace's owners, admins and clients last month's SLA summary.
	MonthlyReports bool
	Metrics        MetricsExporter // optional: OTLP push every minute
	Store          *store.Store
	Prober         Prober
	Notifier       Notifier
	BaseURL        string // web app URL, used for links in alerts
	Now            func() time.Time
	Unit           time.Duration // length of one "interval second"; tests shrink it
	SyncEvery      time.Duration // how often monitor config is reloaded
	MaxConcurrent  int
	RawRetention   time.Duration
	Log            *slog.Logger
}

type Engine struct {
	store          *store.Store
	prober         Prober
	notifier       Notifier
	snapshots      Snapshotter
	discover       func(context.Context) ([]discovery.Container, error)
	discoveryOrg   string
	monthlyReports bool
	metrics        MetricsExporter
	Events         *Hub
	baseURL        string
	now            func() time.Time
	unit           time.Duration
	syncEvery      time.Duration
	sem            chan struct{}
	rawRetention   time.Duration
	log            *slog.Logger

	mu        sync.Mutex // serialises Process so state/incident updates never interleave
	runnersMu sync.Mutex
	runners   map[string]*runner
}

type runner struct {
	cancel    context.CancelFunc
	updatedAt int64
}

func New(o Options) *Engine {
	e := &Engine{
		store: o.Store, prober: o.Prober, notifier: o.Notifier, snapshots: o.Snapshots, discover: o.Discover, discoveryOrg: o.DiscoveryOrg, monthlyReports: o.MonthlyReports, metrics: o.Metrics, Events: NewHub(),
		baseURL: o.BaseURL, now: o.Now, unit: o.Unit, syncEvery: o.SyncEvery,
		rawRetention: o.RawRetention, log: o.Log, runners: map[string]*runner{},
	}
	if e.now == nil {
		e.now = time.Now
	}
	if e.unit == 0 {
		e.unit = time.Second
	}
	if e.syncEvery == 0 {
		e.syncEvery = 5 * time.Second
	}
	if o.MaxConcurrent <= 0 {
		o.MaxConcurrent = 64
	}
	e.sem = make(chan struct{}, o.MaxConcurrent)
	if e.rawRetention == 0 {
		e.rawRetention = 30 * 24 * time.Hour
	}
	if e.log == nil {
		e.log = slog.Default()
	}
	return e
}

// Run blocks until ctx is cancelled.
func (e *Engine) Run(ctx context.Context) {
	e.sync(ctx)
	// Delivery runs on its own so a slow receiver never delays config reloads or housekeeping.
	var wg sync.WaitGroup
	defer wg.Wait()
	wg.Go(func() {
		t := time.NewTicker(2 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				e.AnnounceToSubscribers(ctx)
				e.DeliverOutbox(ctx)
			}
		}
	})
	syncT := time.NewTicker(e.syncEvery)
	houseT := time.NewTicker(5 * time.Minute)
	discoverT := time.NewTicker(time.Minute)
	defer discoverT.Stop()
	metricsT := time.NewTicker(time.Minute)
	defer metricsT.Stop()
	if e.discover != nil {
		e.Discover(ctx)
	}
	defer syncT.Stop()
	defer houseT.Stop()
	for {
		select {
		case <-ctx.Done():
			e.stopAll()
			return
		case <-syncT.C:
			e.sync(ctx)
		case <-metricsT.C:
			if e.metrics != nil {
				e.ExportMetrics(ctx)
			}
		case <-discoverT.C:
			if e.discover != nil {
				e.Discover(ctx)
			}
		case <-houseT.C:
			e.CheckAnomalies(ctx)
			if e.monthlyReports {
				e.SendMonthlyReports(ctx)
			}
			if err := e.Rollup(ctx); err != nil {
				e.log.Error("rollup failed", "error", err)
			}
			if err := e.Prune(ctx); err != nil {
				e.log.Error("prune failed", "error", err)
			}
		}
	}
}

// sync starts, restarts or stops runners so they match the enabled monitors.
// Polling (instead of a signal from the web app) means no change can be missed.
func (e *Engine) sync(ctx context.Context) {
	monitors, err := e.store.Monitors(ctx)
	if err != nil {
		e.log.Error("loading monitors failed", "error", err)
		return
	}
	e.runnersMu.Lock()
	defer e.runnersMu.Unlock()
	seen := map[string]bool{}
	for _, m := range monitors {
		seen[m.ID] = true
		if r, ok := e.runners[m.ID]; ok {
			if r.updatedAt == m.UpdatedAt {
				continue
			}
			r.cancel()
		}
		rctx, cancel := context.WithCancel(ctx)
		e.runners[m.ID] = &runner{cancel: cancel, updatedAt: m.UpdatedAt}
		go e.loop(rctx, m)
	}
	for id, r := range e.runners {
		if !seen[id] {
			r.cancel()
			delete(e.runners, id)
		}
	}
}

func (e *Engine) stopAll() {
	e.runnersMu.Lock()
	defer e.runnersMu.Unlock()
	for id, r := range e.runners {
		r.cancel()
		delete(e.runners, id)
	}
}

func (e *Engine) loop(ctx context.Context, m store.Monitor) {
	interval := time.Duration(max(m.IntervalSeconds, 1)) * e.unit
	// Spread first checks so a restart does not fire every monitor at once. Push monitors keep
	// the whole interval, so cron jobs can catch up on heartbeats missed during the restart.
	spread := interval
	if m.Type != "push" {
		spread = min(interval, 30*e.unit)
	}
	if !sleep(ctx, rand.N(spread)) {
		return
	}
	for {
		e.sem <- struct{}{}
		res := e.probe(ctx, m)
		<-e.sem
		if ctx.Err() != nil {
			return
		}
		// A fresh push heartbeat was already recorded when it arrived.
		if m.Type != "push" || !res.OK {
			e.Process(ctx, m, res)
		}
		delay := interval
		if st, err := e.store.LoadState(ctx, m.ID); err == nil && state.Retrying(st, m.Retries) {
			delay = min(interval, 20*e.unit)
		}
		if !sleep(ctx, delay) {
			return
		}
	}
}

func sleep(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}

// probe runs an active check, or for push monitors checks the heartbeat is fresh.
func (e *Engine) probe(ctx context.Context, m store.Monitor) check.Result {
	if m.Type != "push" {
		return e.prober.Run(ctx, m)
	}
	lastOK, err := e.store.LastOKAt(ctx, m.ID)
	if err != nil {
		return check.Result{Message: err.Error()}
	}
	// A new or edited monitor gets one full interval before it counts as missing.
	ref := time.UnixMilli(max(lastOK, m.UpdatedAt))
	age := e.now().Sub(ref)
	if age > time.Duration(m.IntervalSeconds)*e.unit {
		return check.Result{Message: fmt.Sprintf("no heartbeat for %s", age.Round(time.Second))}
	}
	return check.Result{OK: true, Message: "heartbeat fresh"}
}

// RunNow checks an enabled monitor immediately (the dashboard's "test now" button).
func (e *Engine) RunNow(ctx context.Context, id string) (check.Result, error) {
	monitors, err := e.store.Monitors(ctx)
	if err != nil {
		return check.Result{}, err
	}
	for _, m := range monitors {
		if m.ID != id {
			continue
		}
		if m.Type == "push" {
			return check.Result{}, errors.New("push monitors wait for heartbeats")
		}
		res := e.probe(ctx, m)
		e.Process(ctx, m, res)
		return res, nil
	}
	return check.Result{}, ErrNotFound
}

// Push records a heartbeat sent to /push/{token}.
func (e *Engine) Push(ctx context.Context, token string, ok bool, message string) error {
	m, err := e.store.MonitorByPushToken(ctx, token)
	if err != nil {
		return ErrNotFound
	}
	if message == "" {
		message = map[bool]string{true: "heartbeat received", false: "reported down"}[ok]
	}
	e.Process(ctx, m, check.Result{OK: ok, Message: message})
	return nil
}

// Process records a result, advances the monitor's state and raises or clears incidents.
func (e *Engine) Process(ctx context.Context, m store.Monitor, res check.Result) {
	// A cancelled caller (an edited monitor, an aborted "test now") must not discard a finished check.
	ctx = context.WithoutCancel(ctx)
	e.mu.Lock()
	defer e.mu.Unlock()
	now := e.now()
	var ev Event
	// One transaction: a result never lands without its state, incident and queued alerts.
	err := e.store.InTx(ctx, func(st *store.Store) (err error) {
		ev, err = e.process(ctx, st, m, res, now)
		return err
	})
	if err != nil {
		e.log.Error("processing result failed", "monitor", m.ID, "error", err)
		return
	}
	e.Events.Publish(ev)
}

// process records res through st and returns the live event to publish once st commits.
func (e *Engine) process(ctx context.Context, st *store.Store, m store.Monitor, res check.Result, now time.Time) (Event, error) {
	if err := st.InsertResult(ctx, m.ID, now, res.OK, res.LatencyMs, res.Message); err != nil {
		return Event{}, err
	}
	for _, l := range res.Locations {
		if err := st.InsertLocationResult(ctx, m.ID, l.Location, now, l.OK, l.LatencyMs); err != nil {
			return Event{}, err
		}
	}
	prev, err := st.LoadState(ctx, m.ID)
	if err != nil {
		return Event{}, err
	}
	inc, err := st.OpenIncidentFor(ctx, m.ID)
	if err != nil {
		return Event{}, err
	}
	maint, err := st.InMaintenance(ctx, m.OrgID, m.ID, now)
	if err != nil {
		return Event{}, err
	}
	next, action := state.Next(state.Input{
		Prev: prev, Result: res, Retries: m.Retries, InMaintenance: maint, IncidentOpen: inc != nil, Now: now,
	})
	if err := st.SaveState(ctx, m.ID, next); err != nil {
		return Event{}, err
	}
	ev := Event{
		Type: "result", MonitorID: m.ID, OrganizationID: m.OrgID, Status: next.Status,
		OK: res.OK, LatencyMs: res.LatencyMs, Message: res.Message, Ts: now.UnixMilli(),
	}
	return ev, e.incident(ctx, st, m, res, inc, next, action, now)
}

// incident opens, resolves, escalates or reminds about m's incident after one result.
func (e *Engine) incident(ctx context.Context, st *store.Store, m store.Monitor, res check.Result, inc *store.Incident, next store.State, action state.Action, now time.Time) error {
	switch action {
	case state.Open:
		id, err := st.OpenIncident(ctx, m.OrgID, m.ID, m.Name+" is down", res.Message, now)
		if err != nil {
			return err
		}
		if e.snapshots == nil {
			_, err = e.alert(ctx, st, m, immediate, "incident.opened", id, m.Name+" is down", res.Message, now, now)
			return err
		}
		// The alert is stored now (so it is never lost) but held until the snapshot is attached.
		held, err := e.alert(ctx, st, m, immediate, "incident.opened", id, m.Name+" is down", res.Message, now, now.Add(snapshotWait))
		if err != nil {
			return err
		}
		go e.attachSnapshots(id, m, held)
		return nil
	case state.Resolve:
		took := now.Sub(time.UnixMilli(inc.StartedAt)).Round(time.Second)
		if err := st.ResolveIncident(ctx, inc.ID, "Recovered: "+res.Message, now); err != nil {
			return err
		}
		alerted, err := e.alertedFor(ctx, st, inc.ID)
		if err != nil {
			return err
		}
		_, err = e.alert(ctx, st, m, alerted, "incident.resolved", inc.ID, m.Name+" is back up",
			fmt.Sprintf("Recovered after %s: %s", took, res.Message), now, now)
		return err
	}

	if inc != nil && inc.Status == "open" && next.Status == "down" {
		if err := e.escalate(ctx, st, m, inc, res, now); err != nil {
			return err
		}
	}

	remindEvery := time.Duration(m.RemindMinutes) * time.Minute
	if inc != nil && inc.Status == "open" && next.Status == "down" && remindEvery > 0 &&
		now.Sub(time.UnixMilli(inc.LastNotifiedAt)) >= remindEvery {
		down := now.Sub(time.UnixMilli(inc.StartedAt)).Round(time.Minute)
		alerted, err := e.alertedFor(ctx, st, inc.ID)
		if err != nil {
			return err
		}
		if _, err := e.alert(ctx, st, m, alerted, "incident.reminder", inc.ID, m.Name+" is still down",
			fmt.Sprintf("Down for %s: %s", down, res.Message), now, now); err != nil {
			return err
		}
		return st.MarkNotified(ctx, inc.ID, now)
	}
	return nil
}

// alert queues the message for the channels of m that pass `to`, due at sendAt, and returns the outbox ids.
func (e *Engine) alert(ctx context.Context, st *store.Store, m store.Monitor, to func(store.Channel) bool, event, incidentID, title, body string, now, sendAt time.Time) ([]int64, error) {
	all, err := st.ChannelsFor(ctx, m)
	if err != nil {
		return nil, err
	}
	var channels []store.Channel
	for _, ch := range all {
		if to(ch) {
			channels = append(channels, ch)
		}
	}
	msg := notify.Message{
		Event: event, Title: title, Body: body, MonitorID: m.ID, MonitorName: m.Name,
		IncidentID: incidentID, Timestamp: now.UTC(),
		Status: map[string]string{"incident.resolved": "up", "latency.anomaly": "degraded"}[event],
	}
	if msg.Status == "" {
		msg.Status = "down"
	}
	if e.baseURL != "" {
		msg.URL = e.baseURL + "/monitors/" + m.ID
	}
	ids := make([]int64, 0, len(channels))
	for _, ch := range channels {
		id, err := st.EnqueueID(ctx, "notify", ch.ID, msg, sendAt)
		if err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, nil
}

// immediate channels alert as soon as an incident opens; the rest are escalation steps.
func immediate(ch store.Channel) bool { return ch.EscalateAfterMinutes == 0 }

// alertedFor matches the channels that heard about the incident: immediate ones plus
// escalation steps already reached, so resolves and reminders go to the same people.
func (e *Engine) alertedFor(ctx context.Context, st *store.Store, incidentID string) (func(store.Channel) bool, error) {
	escalated, err := st.EscalatedChannels(ctx, incidentID)
	if err != nil {
		return nil, err
	}
	return func(ch store.Channel) bool { return immediate(ch) || escalated[ch.ID] }, nil
}

// escalate alerts each delayed channel once its delay has passed while the incident is
// still open and unacknowledged.
func (e *Engine) escalate(ctx context.Context, st *store.Store, m store.Monitor, inc *store.Incident, res check.Result, now time.Time) error {
	escalated, err := st.EscalatedChannels(ctx, inc.ID)
	if err != nil {
		return err
	}
	open := now.Sub(time.UnixMilli(inc.StartedAt))
	due := func(ch store.Channel) bool {
		return !immediate(ch) && !escalated[ch.ID] && open >= time.Duration(ch.EscalateAfterMinutes)*time.Minute
	}
	ids, err := e.alert(ctx, st, m, due, "incident.escalated", inc.ID, m.Name+" is still down (escalated)",
		fmt.Sprintf("Unacknowledged for %s: %s", open.Round(time.Minute), res.Message), now, now)
	if err != nil || len(ids) == 0 {
		return err
	}
	channels, err := st.ChannelsFor(ctx, m)
	if err != nil {
		return err
	}
	for _, ch := range channels {
		if due(ch) {
			if err := st.MarkEscalated(ctx, inc.ID, ch.ID, now); err != nil {
				return err
			}
		}
	}
	return nil
}

// attachSnapshots stores the incident's snapshots and releases its held alerts with them.
func (e *Engine) attachSnapshots(incidentID string, m store.Monitor, held []int64) {
	ctx, cancel := context.WithTimeout(context.Background(), snapshotWait)
	defer cancel()
	var text strings.Builder
	for _, s := range e.snapshots.Snapshots(ctx, m) {
		if err := e.store.InsertSnapshot(context.Background(), incidentID, s.Location, s.TakenAt, s); err != nil {
			e.log.Error("saving snapshot failed", "incident", incidentID, "error", err)
		}
		text.WriteString("\n\n" + s.Text())
	}
	if err := e.store.ReleaseHeld(context.Background(), held, text.String(), e.now()); err != nil {
		e.log.Error("releasing incident alert failed; it goes out after the hold", "incident", incidentID, "error", err)
	}
}
