package engine

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/store"
)

const (
	anomalyFactor     = 2             // last hour's p95 must exceed the baseline by this factor…
	anomalyFloor      = 100           // …and by at least this many ms, so 5→12 ms is not "anomalous"
	anomalyCooldown   = 6 * time.Hour // one alert per slow spell
	anomalyMinSamples = 5             // successful checks needed in the last hour
	anomalyMinHours   = 24            // hourly rollups needed for a baseline
	anomalyBaseline   = 7 * 24 * time.Hour
)

// CheckAnomalies alerts when an opted-in monitor's p95 latency over the last hour is
// far above its 7-day baseline (the median of hourly p95s), even though checks pass.
func (e *Engine) CheckAnomalies(ctx context.Context) {
	monitors, err := e.store.Monitors(ctx)
	if err != nil {
		e.log.Error("loading monitors for anomaly check failed", "error", err)
		return
	}
	for _, m := range monitors {
		if m.LatencyAnomaly {
			if err := e.checkAnomaly(ctx, m); err != nil {
				e.log.Error("anomaly check failed", "monitor", m.ID, "error", err)
			}
		}
	}
}

func (e *Engine) checkAnomaly(ctx context.Context, m store.Monitor) error {
	now := e.now()
	recent, err := e.store.RecentLatencies(ctx, m.ID, now.Add(-time.Hour))
	if err != nil || len(recent) < anomalyMinSamples {
		return err
	}
	hours, err := e.store.HourlyP95s(ctx, m.ID, now.Add(-anomalyBaseline), now.Add(-time.Hour))
	if err != nil || len(hours) < anomalyMinHours {
		return err
	}
	slices.Sort(hours)
	baseline := hours[len(hours)/2]
	p95 := percentile(recent, 0.95)
	if p95 <= baseline*anomalyFactor || p95 < baseline+anomalyFloor {
		return nil
	}
	last, err := e.store.AnomalyAlertedAt(ctx, m.ID)
	if err != nil || now.Sub(last) < anomalyCooldown {
		return err
	}
	if _, err := e.alert(ctx, e.store, m, immediate, "latency.anomaly", "", m.Name+" is unusually slow",
		fmt.Sprintf("p95 latency over the last hour is %d ms, against a 7-day baseline of %d ms.", p95, baseline), now, now); err != nil {
		return err
	}
	return e.store.MarkAnomalyAlerted(ctx, m.ID, now)
}
