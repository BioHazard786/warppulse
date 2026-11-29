package engine

import (
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

func TestLatencyAnomaly(t *testing.T) {
	e, s, c, m := setup(t, storetest.MonitorOpts{})
	storetest.Exec(t, s, `UPDATE monitors SET latency_anomaly = 1`)
	e.Process(ctx, m, okRes()) // creates monitor_state
	now := c.t
	// A week of hourly baseline at p95 = 100 ms.
	for h := 2; h < 7*24; h++ {
		storetest.Exec(t, s, `INSERT INTO rollups (monitor_id, bucket, ts, total, up, latency_p50, latency_p95) VALUES ('m1','hour',?,60,60,80,100)`,
			now.Add(-time.Duration(h)*time.Hour).Truncate(time.Hour).UnixMilli())
	}
	// The last hour is slow.
	for i := range 10 {
		storetest.Exec(t, s, `INSERT INTO results (monitor_id, ts, ok, latency_ms, message) VALUES ('m1',?,1,500,'')`,
			now.Add(-time.Duration(i)*time.Minute).UnixMilli())
	}

	e.CheckAnomalies(ctx)
	if got := alertsByChannel(t, e); len(got["c1"]) != 1 || got["c1"][0] != "latency.anomaly" {
		t.Fatalf("want one anomaly alert, got %v", got)
	}
	c.advance(time.Hour)
	e.CheckAnomalies(ctx)
	if got := alertsByChannel(t, e); len(got["c1"]) != 1 {
		t.Fatalf("cooldown ignored: %v", got)
	}
}

func TestNoAnomalyWithoutBaselineOrOptIn(t *testing.T) {
	e, s, c, m := setup(t, storetest.MonitorOpts{})
	e.Process(ctx, m, okRes())
	for i := range 10 {
		storetest.Exec(t, s, `INSERT INTO results (monitor_id, ts, ok, latency_ms, message) VALUES ('m1',?,1,5000,'')`,
			c.t.Add(-time.Duration(i)*time.Minute).UnixMilli())
	}
	e.CheckAnomalies(ctx) // not opted in
	storetest.Exec(t, s, `UPDATE monitors SET latency_anomaly = 1`)
	e.CheckAnomalies(ctx) // opted in, but no baseline yet
	if got := alertsByChannel(t, e); len(got) != 0 {
		t.Fatalf("got %v", got)
	}
}
