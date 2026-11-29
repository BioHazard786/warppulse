package store

import (
	"context"
	"time"
)

type MonthlyRow struct {
	Name          string
	Up, Total     int
	IncidentCount int
}

type OrgReport struct {
	OrgID, OrgName string
	Recipients     []string
	Rows           []MonthlyRow
}

// PendingReports returns, for each workspace without a delivery for month, its
// recipients (owners, admins and clients) and per-monitor totals for [from, to).
func (s *Store) PendingReports(ctx context.Context, month string, from, to time.Time) ([]OrgReport, error) {
	rows, err := s.q().QueryContext(ctx, `SELECT o.id, o.name FROM organization o
		WHERE NOT EXISTS (SELECT 1 FROM report_deliveries r WHERE r.organization_id = o.id AND r.month = ?)`, month)
	if err != nil {
		return nil, err
	}
	var out []OrgReport
	for rows.Next() {
		var r OrgReport
		if err := rows.Scan(&r.OrgID, &r.OrgName); err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range out {
		r := &out[i]
		// Roles are stored as "a,b" for multi-role members.
		mails, err := s.q().QueryContext(ctx, `SELECT DISTINCT u.email FROM member m JOIN user u ON u.id = m.user_id
			WHERE m.organization_id = ? AND (',' || replace(m.role, ' ', '') || ',') GLOB '*,owner,*'
			OR m.organization_id = ? AND (',' || replace(m.role, ' ', '') || ',') GLOB '*,admin,*'
			OR m.organization_id = ? AND (',' || replace(m.role, ' ', '') || ',') GLOB '*,client,*'
			ORDER BY u.email`, r.OrgID, r.OrgID, r.OrgID)
		if err != nil {
			return nil, err
		}
		for mails.Next() {
			var e string
			if err := mails.Scan(&e); err != nil {
				mails.Close()
				return nil, err
			}
			r.Recipients = append(r.Recipients, e)
		}
		mails.Close()
		if err := mails.Err(); err != nil {
			return nil, err
		}
		mons, err := s.q().QueryContext(ctx, `SELECT m.name,
			coalesce((SELECT sum(up) FROM rollups WHERE monitor_id = m.id AND bucket = 'day' AND ts >= ? AND ts < ?), 0),
			coalesce((SELECT sum(total) FROM rollups WHERE monitor_id = m.id AND bucket = 'day' AND ts >= ? AND ts < ?), 0),
			(SELECT count(*) FROM incidents WHERE monitor_id = m.id AND started_at >= ? AND started_at < ?)
			FROM monitors m WHERE m.organization_id = ? ORDER BY m.name`,
			from.UnixMilli(), to.UnixMilli(), from.UnixMilli(), to.UnixMilli(), from.UnixMilli(), to.UnixMilli(), r.OrgID)
		if err != nil {
			return nil, err
		}
		for mons.Next() {
			var row MonthlyRow
			if err := mons.Scan(&row.Name, &row.Up, &row.Total, &row.IncidentCount); err != nil {
				mons.Close()
				return nil, err
			}
			r.Rows = append(r.Rows, row)
		}
		mons.Close()
		if err := mons.Err(); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func (s *Store) MarkReportSent(ctx context.Context, orgID, month string, now time.Time) error {
	_, err := s.q().ExecContext(ctx, `INSERT OR IGNORE INTO report_deliveries (organization_id, month, sent_at) VALUES (?,?,?)`,
		orgID, month, now.UnixMilli())
	return err
}

type MonitorStatus struct {
	ID, Name, OrgID, Type, Status string
	LatencyMs                     int // -1 = unknown
}

// MonitorStatuses returns every enabled monitor's current status and last latency.
func (s *Store) MonitorStatuses(ctx context.Context) ([]MonitorStatus, error) {
	rows, err := s.q().QueryContext(ctx, `SELECT m.id, m.name, m.organization_id, m.type,
		coalesce(st.status, 'pending'), coalesce(st.last_latency_ms, -1)
		FROM monitors m LEFT JOIN monitor_state st ON st.monitor_id = m.id WHERE m.enabled = 1 ORDER BY m.id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []MonitorStatus
	for rows.Next() {
		var r MonitorStatus
		if err := rows.Scan(&r.ID, &r.Name, &r.OrgID, &r.Type, &r.Status, &r.LatencyMs); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
