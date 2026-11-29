package store

import (
	"context"
	"encoding/json"
	"strconv"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/discovery"
)

// SyncDiscovered makes the org's monitors from one discovery source (e.g. "engine" or
// "agent:<id>") match ms: create new ones, update changed ones, delete vanished ones.
// Discovered monitors are managed (read-only in the dashboard) and, for an agent source,
// checked from that agent. Monitors from other sources or the dashboard are never touched.
func (s *Store) SyncDiscovered(ctx context.Context, orgID, source, agentID string, ms []discovery.Monitor, now time.Time) error {
	return s.InTx(ctx, func(s *Store) error { return s.syncDiscovered(ctx, orgID, source, agentID, ms, now) })
}

func (s *Store) syncDiscovered(ctx context.Context, orgID, source, agentID string, ms []discovery.Monitor, now time.Time) error {
	tx := s.q()
	prefix := source + "/"
	type row struct{ id, sig string }
	existing := map[string]row{}
	rows, err := tx.QueryContext(ctx, `SELECT id, discovered_key, name || type || config || interval_seconds || tags || container
		FROM monitors WHERE organization_id = ? AND substr(discovered_key, 1, ?) = ?`, orgID, len(prefix), prefix)
	if err != nil {
		return err
	}
	for rows.Next() {
		var key string
		var r row
		if err := rows.Scan(&r.id, &key, &r.sig); err != nil {
			rows.Close()
			return err
		}
		existing[key] = r
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	nowMs := now.UnixMilli()
	seen := map[string]bool{}
	for _, m := range ms {
		key := prefix + m.Key
		seen[key] = true
		tags, _ := json.Marshal(append([]string{}, m.Tags...))
		sig := m.Name + m.Type + string(m.Config) + itoa(m.Interval) + string(tags) + m.Container
		id := existing[key].id
		switch {
		case id == "":
			id = newID()
			_, err = tx.ExecContext(ctx, `INSERT INTO monitors (id, organization_id, name, type, config, interval_seconds,
				tags, container, managed, discovered_key, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,1,?,?,?)`,
				id, orgID, m.Name, m.Type, string(m.Config), m.Interval, string(tags), m.Container, key, nowMs, nowMs)
		case existing[key].sig != sig:
			_, err = tx.ExecContext(ctx, `UPDATE monitors SET name=?, type=?, config=?, interval_seconds=?, tags=?,
				container=?, updated_at=? WHERE id=?`, m.Name, m.Type, string(m.Config), m.Interval, string(tags), m.Container, nowMs, id)
		}
		if err != nil {
			return err
		}
		if agentID != "" {
			if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO monitor_agents (monitor_id, agent_id) VALUES (?,?)`, id, agentID); err != nil {
				return err
			}
		}
		if m.StatusPage != "" {
			// shortcut: a component is only ever added; moving the label to another page leaves the old component until the monitor is removed.
			if _, err := tx.ExecContext(ctx, `INSERT INTO status_page_components (id, status_page_id, monitor_id, position)
				SELECT ?, p.id, ?, coalesce((SELECT max(position) + 1 FROM status_page_components WHERE status_page_id = p.id), 0)
				FROM status_pages p WHERE p.organization_id = ? AND p.slug = ?
				AND NOT EXISTS (SELECT 1 FROM status_page_components c WHERE c.status_page_id = p.id AND c.monitor_id = ?)`,
				newID(), id, orgID, m.StatusPage, id); err != nil {
				return err
			}
		}
	}
	for key, r := range existing {
		if !seen[key] {
			if _, err := tx.ExecContext(ctx, `DELETE FROM monitors WHERE id = ?`, r.id); err != nil {
				return err
			}
		}
	}
	return nil
}

func itoa(n int) string { return strconv.Itoa(n) }

// OrgID resolves an organization id or slug.
func (s *Store) OrgID(ctx context.Context, idOrSlug string) (string, error) {
	var id string
	err := s.q().QueryRowContext(ctx, `SELECT id FROM organization WHERE id = ? OR slug = ? LIMIT 1`, idOrSlug, idOrSlug).Scan(&id)
	return id, err
}
