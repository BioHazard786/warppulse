package store

import (
	"context"
	"time"
)

// IncidentUpdate is an incident update not yet announced to status page subscribers.
type IncidentUpdate struct {
	ID, IncidentID, IncidentTitle, MonitorID string
	Status, Source, Message                  string
	CreatedAt                                int64
}

func (s *Store) UnannouncedUpdates(ctx context.Context, limit int) ([]IncidentUpdate, error) {
	rows, err := s.q().QueryContext(ctx, `SELECT u.id, u.incident_id, i.title, coalesce(i.monitor_id, ''),
		u.status, u.source, u.message, u.created_at
		FROM incident_updates u JOIN incidents i ON i.id = u.incident_id
		WHERE u.subscribers_notified_at IS NULL ORDER BY u.created_at LIMIT ?`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []IncidentUpdate
	for rows.Next() {
		var u IncidentUpdate
		if err := rows.Scan(&u.ID, &u.IncidentID, &u.IncidentTitle, &u.MonitorID, &u.Status, &u.Source, &u.Message, &u.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

// PageAudience is a status page an incident appears on; Component is the public name of its monitor there.
type PageAudience struct{ ID, Title, Slug, Domain, Component string }

func (s *Store) IncidentPages(ctx context.Context, incidentID string) ([]PageAudience, error) {
	rows, err := s.q().QueryContext(ctx, `SELECT p.id, p.title, p.slug, coalesce(p.domain, ''),
		coalesce(c.display_name, m.name, '')
		FROM incidents i
		JOIN status_pages p ON p.id = i.status_page_id OR EXISTS (
			SELECT 1 FROM status_page_components x WHERE x.status_page_id = p.id AND x.monitor_id = i.monitor_id)
		LEFT JOIN status_page_components c ON c.status_page_id = p.id AND c.monitor_id = i.monitor_id
		LEFT JOIN monitors m ON m.id = i.monitor_id
		WHERE i.id = ? GROUP BY p.id`, incidentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []PageAudience
	for rows.Next() {
		var p PageAudience
		if err := rows.Scan(&p.ID, &p.Title, &p.Slug, &p.Domain, &p.Component); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

type Subscriber struct{ Kind, Target, Token string }

func (s *Store) ConfirmedSubscribers(ctx context.Context, pageID string) ([]Subscriber, error) {
	rows, err := s.q().QueryContext(ctx, `SELECT kind, target, token FROM subscribers
		WHERE status_page_id = ? AND confirmed_at IS NOT NULL`, pageID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Subscriber
	for rows.Next() {
		var sub Subscriber
		if err := rows.Scan(&sub.Kind, &sub.Target, &sub.Token); err != nil {
			return nil, err
		}
		out = append(out, sub)
	}
	return out, rows.Err()
}

func (s *Store) MarkAnnounced(ctx context.Context, updateID string, now time.Time) error {
	_, err := s.q().ExecContext(ctx, `UPDATE incident_updates SET subscribers_notified_at = ? WHERE id = ?`, now.UnixMilli(), updateID)
	return err
}
