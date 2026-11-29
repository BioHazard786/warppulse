package agent

import (
	"context"
	"sync"
	"time"
)

// Watchdog notices when the hub has been silent for longer than After and raises one
// alert through a channel configured on the agent itself, then one when it is back.
// That covers the case where the engine (and so all its alerting) is down.
type Watchdog struct {
	After time.Duration
	Alert func(ctx context.Context, down bool, silentFor time.Duration) error

	mu        sync.Mutex
	lastHeard time.Time
	alerted   bool
}

// Heard records any frame from the hub.
func (w *Watchdog) Heard(now time.Time) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.lastHeard = now
}

// Check sends an alert on a state change. A failed send is retried on the next Check.
func (w *Watchdog) Check(ctx context.Context, now time.Time) {
	w.mu.Lock()
	if w.lastHeard.IsZero() {
		w.lastHeard = now // never connected yet: start counting now
	}
	silent := now.Sub(w.lastHeard)
	down := silent > w.After
	changed := down != w.alerted
	w.mu.Unlock()
	if !changed {
		return
	}
	if err := w.Alert(ctx, down, silent); err != nil {
		return
	}
	w.mu.Lock()
	w.alerted = down
	w.mu.Unlock()
}
