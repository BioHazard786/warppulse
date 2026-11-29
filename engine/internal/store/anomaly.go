package store

import (
	"context"
	"time"
)

func (s *Store) ints(ctx context.Context, q string, args ...any) ([]int, error) {
	rows, err := s.q().QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []int
	for rows.Next() {
		var v int
		if err := rows.Scan(&v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// RecentLatencies returns the latencies of successful checks since `since`.
func (s *Store) RecentLatencies(ctx context.Context, monitorID string, since time.Time) ([]int, error) {
	return s.ints(ctx, `SELECT latency_ms FROM results WHERE monitor_id = ? AND ok = 1 AND ts >= ? AND latency_ms IS NOT NULL`,
		monitorID, since.UnixMilli())
}

// HourlyP95s returns the p95 of each hour rollup in [from, to).
func (s *Store) HourlyP95s(ctx context.Context, monitorID string, from, to time.Time) ([]int, error) {
	return s.ints(ctx, `SELECT latency_p95 FROM rollups WHERE monitor_id = ? AND bucket = 'hour' AND ts >= ? AND ts < ?
		AND latency_p95 IS NOT NULL`, monitorID, from.UnixMilli(), to.UnixMilli())
}

func (s *Store) AnomalyAlertedAt(ctx context.Context, monitorID string) (time.Time, error) {
	var ms int64
	err := s.q().QueryRowContext(ctx, `SELECT coalesce(max(anomaly_alerted_at), 0) FROM monitor_state WHERE monitor_id = ?`, monitorID).Scan(&ms)
	return time.UnixMilli(ms), err
}

func (s *Store) MarkAnomalyAlerted(ctx context.Context, monitorID string, now time.Time) error {
	_, err := s.q().ExecContext(ctx, `UPDATE monitor_state SET anomaly_alerted_at = ? WHERE monitor_id = ?`, now.UnixMilli(), monitorID)
	return err
}
