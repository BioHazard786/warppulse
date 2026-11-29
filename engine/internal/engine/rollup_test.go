package engine

import (
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

func TestPercentile(t *testing.T) {
	xs := []int{10, 20, 30, 40, 50, 60, 70, 80, 90, 100}
	if p := percentile(xs, 0.5); p != 50 {
		t.Errorf("p50 %d", p)
	}
	if p := percentile(xs, 0.95); p != 100 {
		t.Errorf("p95 %d", p)
	}
	if p := percentile([]int{7}, 0.95); p != 7 {
		t.Errorf("single %d", p)
	}
	if p := percentile(nil, 0.5); p != -1 {
		t.Errorf("empty %d", p)
	}
}

func TestRollupCompletedBucketsOnly(t *testing.T) {
	e, s, c, _ := setup(t, storetest.MonitorOpts{})
	hour := time.Date(2026, 3, 9, 10, 0, 0, 0, time.UTC) // yesterday 10:00
	for i, lat := range []int{100, 200, 300, 400} {
		s.InsertResult(ctx, "m1", hour.Add(time.Duration(i)*time.Minute), true, lat, "")
	}
	s.InsertResult(ctx, "m1", hour.Add(10*time.Minute), false, 5, "down")
	s.InsertResult(ctx, "m1", c.t, true, 50, "") // current hour (12:00-13:00): not rolled up yet

	for range 2 { // idempotent
		if err := e.Rollup(ctx); err != nil {
			t.Fatal(err)
		}
	}
	var total, up, p50, p95 int
	err := s.DB.QueryRow(`SELECT total, up, latency_p50, latency_p95 FROM rollups WHERE monitor_id='m1' AND bucket='hour' AND ts=?`,
		hour.UnixMilli()).Scan(&total, &up, &p50, &p95)
	if err != nil || total != 5 || up != 4 || p50 != 200 || p95 != 400 {
		t.Fatalf("hour rollup total=%d up=%d p50=%d p95=%d err=%v", total, up, p50, p95, err)
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM rollups WHERE bucket='hour'`); n != 1 {
		t.Fatalf("hour buckets %d (current hour must wait)", n)
	}
	day := time.Date(2026, 3, 9, 0, 0, 0, 0, time.UTC)
	if n := storetest.Count(t, s, `SELECT total FROM rollups WHERE bucket='day' AND ts=?`, day.UnixMilli()); n != 5 {
		t.Fatalf("day total %d", n)
	}
}

func TestPrune(t *testing.T) {
	e, s, c, _ := setup(t, storetest.MonitorOpts{})
	e.rawRetention = 30 * 24 * time.Hour
	s.InsertResult(ctx, "m1", c.t.Add(-31*24*time.Hour), true, 1, "")
	s.InsertResult(ctx, "m1", c.t.Add(-29*24*time.Hour), true, 1, "")
	storetest.Exec(t, s, `INSERT INTO rollups (monitor_id, bucket, ts, total, up) VALUES ('m1','hour',?,1,1), ('m1','hour',?,1,1), ('m1','day',?,1,1)`,
		c.t.Add(-91*24*time.Hour).UnixMilli(), c.t.Add(-89*24*time.Hour).UnixMilli(), c.t.Add(-300*24*time.Hour).UnixMilli())
	storetest.Exec(t, s, `INSERT INTO outbox (kind, payload, result, created_at) VALUES ('email','{}','sent',?), ('email','{}',NULL,?)`,
		c.t.Add(-8*24*time.Hour).UnixMilli(), c.t.Add(-8*24*time.Hour).UnixMilli())

	if err := e.Prune(ctx); err != nil {
		t.Fatal(err)
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM results`); n != 1 {
		t.Errorf("results %d", n)
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM rollups`); n != 2 {
		t.Errorf("rollups %d", n)
	}
	if n := storetest.Count(t, s, `SELECT count(*) FROM outbox`); n != 1 {
		t.Errorf("outbox %d (pending items must survive)", n)
	}
}
