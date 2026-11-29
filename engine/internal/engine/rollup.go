package engine

import (
	"context"
	"database/sql"
	"math"
	"slices"
	"time"
)

var buckets = []struct {
	name   string
	size   time.Duration
	retain time.Duration
}{
	{"hour", time.Hour, 90 * 24 * time.Hour},
	{"day", 24 * time.Hour, 400 * 24 * time.Hour},
}

// percentile returns the nearest-rank percentile of xs, or -1 when xs is empty.
func percentile(xs []int, p float64) int {
	if len(xs) == 0 {
		return -1
	}
	sorted := slices.Clone(xs)
	slices.Sort(sorted)
	idx := int(math.Ceil(p*float64(len(sorted)))) - 1
	return sorted[max(idx, 0)]
}

// Rollup aggregates every completed hour and day (UTC) that has raw results but no rollup yet.
func (e *Engine) Rollup(ctx context.Context) error {
	now := e.now()
	for _, b := range buckets {
		size := b.size.Milliseconds()
		end := now.UnixMilli() - now.UnixMilli()%size
		// Per-monitor subqueries hit the rollups key and the results index; a join of the two
		// tables would pair every raw result with every rollup row before grouping.
		rows, err := e.store.DB.QueryContext(ctx, `SELECT m.id, coalesce(
				(SELECT max(ts) FROM rollups WHERE monitor_id = m.id AND bucket = ?) + ?,
				(SELECT min(ts) FROM results WHERE monitor_id = m.id))
			FROM monitors m WHERE EXISTS (SELECT 1 FROM results WHERE monitor_id = m.id)`, b.name, size)
		if err != nil {
			return err
		}
		type pending struct {
			id    string
			start int64
		}
		var todo []pending
		for rows.Next() {
			var p pending
			if err := rows.Scan(&p.id, &p.start); err != nil {
				rows.Close()
				return err
			}
			todo = append(todo, p)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		for _, p := range todo {
			start := p.start - p.start%size
			if start >= end {
				continue
			}
			if err := e.rollupRange(ctx, p.id, b.name, size, start, end); err != nil {
				return err
			}
		}
	}
	return nil
}

func (e *Engine) rollupRange(ctx context.Context, monitorID, bucket string, size, start, end int64) error {
	rows, err := e.store.DB.QueryContext(ctx, `SELECT ts, ok, coalesce(latency_ms, 0) FROM results
		WHERE monitor_id = ? AND ts >= ? AND ts < ? ORDER BY ts`, monitorID, start, end)
	if err != nil {
		return err
	}
	type agg struct {
		total, up int
		lat       []int
	}
	groups := map[int64]*agg{}
	var order []int64
	for rows.Next() {
		var ts int64
		var ok bool
		var lat int
		if err := rows.Scan(&ts, &ok, &lat); err != nil {
			rows.Close()
			return err
		}
		key := ts - ts%size
		g, seen := groups[key]
		if !seen {
			g = &agg{}
			groups[key] = g
			order = append(order, key)
		}
		g.total++
		if ok {
			g.up++
			g.lat = append(g.lat, lat)
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, key := range order {
		g := groups[key]
		p50, p95 := nullable(percentile(g.lat, 0.5)), nullable(percentile(g.lat, 0.95))
		if _, err := e.store.DB.ExecContext(ctx, `INSERT OR REPLACE INTO rollups
			(monitor_id, bucket, ts, total, up, latency_p50, latency_p95) VALUES (?,?,?,?,?,?,?)`,
			monitorID, bucket, key, g.total, g.up, p50, p95); err != nil {
			return err
		}
	}
	return nil
}

func nullable(v int) sql.NullInt64 { return sql.NullInt64{Int64: int64(v), Valid: v >= 0} }

// Prune deletes raw results, rollups and finished outbox rows past their retention.
func (e *Engine) Prune(ctx context.Context) error {
	now := e.now()
	stmts := []struct {
		q   string
		arg int64
	}{
		// "monitor_id IN" lets SQLite walk the (monitor_id, ts) index instead of scanning every row;
		// results of deleted monitors are already gone through ON DELETE CASCADE.
		{`DELETE FROM results WHERE monitor_id IN (SELECT id FROM monitors) AND ts < ?`, now.Add(-e.rawRetention).UnixMilli()},
		{`DELETE FROM location_results WHERE monitor_id IN (SELECT id FROM monitors) AND ts < ?`, now.Add(-e.rawRetention).UnixMilli()},
		{`DELETE FROM outbox WHERE result IS NOT NULL AND created_at < ?`, now.Add(-7 * 24 * time.Hour).UnixMilli()},
	}
	for _, b := range buckets {
		stmts = append(stmts, struct {
			q   string
			arg int64
		}{`DELETE FROM rollups WHERE bucket = '` + b.name + `' AND ts < ?`, now.Add(-b.retain).UnixMilli()})
	}
	for _, s := range stmts {
		if _, err := e.store.DB.ExecContext(ctx, s.q, s.arg); err != nil {
			return err
		}
	}
	return nil
}
