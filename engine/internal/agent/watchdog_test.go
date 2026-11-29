package agent

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestWatchdogAlertsOnceAndRecovers(t *testing.T) {
	var sent []bool
	fail := false
	w := &Watchdog{After: 2 * time.Minute, Alert: func(_ context.Context, down bool, _ time.Duration) error {
		if fail {
			return errors.New("network down here too")
		}
		sent = append(sent, down)
		return nil
	}}
	t0 := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	ctx := context.Background()

	w.Heard(t0)
	w.Check(ctx, t0.Add(time.Minute)) // still fine
	fail = true
	w.Check(ctx, t0.Add(3*time.Minute)) // silent, but the alert cannot be sent: retried later
	fail = false
	w.Check(ctx, t0.Add(4*time.Minute)) // alert
	w.Check(ctx, t0.Add(5*time.Minute)) // no repeat
	w.Heard(t0.Add(6 * time.Minute))
	w.Check(ctx, t0.Add(6*time.Minute)) // recovery notice
	w.Check(ctx, t0.Add(7*time.Minute))

	if len(sent) != 2 || !sent[0] || sent[1] {
		t.Fatalf("sent %v, want [down, up]", sent)
	}
}

func TestWatchdogStartsCountingFromStart(t *testing.T) {
	alerts := 0
	w := &Watchdog{After: time.Minute, Alert: func(context.Context, bool, time.Duration) error { alerts++; return nil }}
	t0 := time.Now()
	w.Check(context.Background(), t0) // first check arms the timer: a hub that was never reached still alerts
	w.Check(context.Background(), t0.Add(2*time.Minute))
	if alerts != 1 {
		t.Fatalf("alerts = %d", alerts)
	}
}
