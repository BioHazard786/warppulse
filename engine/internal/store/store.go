// Package store reads and writes the SQLite database whose schema is owned by the
// web app's Drizzle migrations (web/src/db/schema.ts). Column names here must match.
package store

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	_ "modernc.org/sqlite"
)

type Store struct {
	DB *sql.DB
	tx *sql.Tx // set inside InTx
}

type querier interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

// q is the open transaction inside InTx, else the pool.
func (s *Store) q() querier {
	if s.tx != nil {
		return s.tx
	}
	return s.DB
}

// InTx runs fn with a Store whose queries share one transaction, committed when fn
// returns nil; inside a transaction it joins it. With one pooled connection, fn must
// use only the Store it is given, or it waits for itself.
func (s *Store) InTx(ctx context.Context, fn func(*Store) error) error {
	if s.tx != nil {
		return fn(s)
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := fn(&Store{DB: s.DB, tx: tx}); err != nil {
		return err
	}
	return tx.Commit()
}

func Open(path string) (*Store, error) {
	// _txlock=immediate takes the write lock at BEGIN, so busy_timeout applies; a deferred
	// transaction that reads first fails at once with SQLITE_BUSY when the web app wrote meanwhile.
	dsn := "file:" + path + "?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)" +
		"&_pragma=foreign_keys(ON)&_pragma=synchronous(NORMAL)&_txlock=immediate"
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	// One connection serialises the engine's own writes; WAL + busy_timeout handle the web app.
	db.SetMaxOpenConns(1)
	if err := db.Ping(); err != nil {
		db.Close()
		return nil, err
	}
	return &Store{DB: db}, nil
}

func (s *Store) Close() error { return s.DB.Close() }

var requiredTables = []string{
	"organization", "monitors", "monitor_state", "results", "rollups", "incidents",
	"incident_updates", "maintenance_windows", "notification_channels", "monitor_channels", "outbox",
	"agents", "monitor_agents", "status_pages", "status_page_components", "subscribers", "snapshots", "location_results", "incident_escalations", "report_deliveries",
}

// CheckSchema fails when the web app has not applied its migrations yet.
func (s *Store) CheckSchema(ctx context.Context) error {
	for _, table := range requiredTables {
		var name string
		err := s.q().QueryRowContext(ctx, `SELECT name FROM sqlite_master WHERE type='table' AND name=?`, table).Scan(&name)
		if errors.Is(err, sql.ErrNoRows) {
			return fmt.Errorf("table %q missing: start the web app once so it applies its migrations", table)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

func newID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

type Monitor struct {
	ID, OrgID, Name, Type string
	Config                json.RawMessage
	Secret, PushToken     string
	IntervalSeconds       int
	TimeoutSeconds        int
	Retries               int
	RemindMinutes         int
	Tags                  []string
	Container             string   // Docker container whose logs go into incident snapshots
	LatencyAnomaly        bool     // alert when p95 latency jumps far above its baseline
	AgentIDs              []string // empty = checked from the engine itself
	UpdatedAt             int64
}

const monitorCols = `id, organization_id, name, type, config, coalesce(secret,''), coalesce(push_token,''),
	interval_seconds, timeout_seconds, retries, remind_minutes, tags, updated_at, container, latency_anomaly,
	(SELECT json_group_array(agent_id) FROM monitor_agents WHERE monitor_id = monitors.id)`

func scanMonitor(row interface{ Scan(...any) error }) (Monitor, error) {
	var m Monitor
	var config, tags, agentIDs string
	err := row.Scan(&m.ID, &m.OrgID, &m.Name, &m.Type, &config, &m.Secret, &m.PushToken,
		&m.IntervalSeconds, &m.TimeoutSeconds, &m.Retries, &m.RemindMinutes, &tags, &m.UpdatedAt, &m.Container, &m.LatencyAnomaly, &agentIDs)
	if err != nil {
		return m, err
	}
	m.Config = json.RawMessage(config)
	_ = json.Unmarshal([]byte(tags), &m.Tags)
	_ = json.Unmarshal([]byte(agentIDs), &m.AgentIDs)
	return m, nil
}

// Monitors returns every enabled monitor.
func (s *Store) Monitors(ctx context.Context) ([]Monitor, error) {
	rows, err := s.q().QueryContext(ctx, `SELECT `+monitorCols+` FROM monitors WHERE enabled = 1`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Monitor
	for rows.Next() {
		m, err := scanMonitor(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *Store) MonitorByPushToken(ctx context.Context, token string) (Monitor, error) {
	return scanMonitor(s.q().QueryRowContext(ctx,
		`SELECT `+monitorCols+` FROM monitors WHERE push_token = ? AND type = 'push' AND enabled = 1`, token))
}

type Agent struct{ ID, OrgID, Name, Location, TokenHash string }

// AgentByTokenHash finds the agent whose token hashes (SHA-256, hex) to hash.
func (s *Store) AgentByTokenHash(ctx context.Context, hash string) (Agent, error) {
	var a Agent
	err := s.q().QueryRowContext(ctx, `SELECT id, organization_id, name, location, token_hash FROM agents WHERE token_hash = ?`, hash).
		Scan(&a.ID, &a.OrgID, &a.Name, &a.Location, &a.TokenHash)
	return a, err
}

// TouchAgent records that the agent is connected; false means it was deleted.
func (s *Store) TouchAgent(ctx context.Context, id string, now time.Time) (bool, error) {
	res, err := s.q().ExecContext(ctx, `UPDATE agents SET last_seen_at = ? WHERE id = ?`, now.UnixMilli(), id)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

type State struct {
	Status              string
	ConsecutiveFailures int
	Since               int64
	LastCheckedAt       int64
	LastLatencyMs       int
	LastMessage         string
}

func (s *Store) LoadState(ctx context.Context, monitorID string) (State, error) {
	st := State{Status: "pending"}
	err := s.q().QueryRowContext(ctx, `SELECT status, consecutive_failures, coalesce(since,0),
		coalesce(last_checked_at,0), coalesce(last_latency_ms,0), coalesce(last_message,'')
		FROM monitor_state WHERE monitor_id = ?`, monitorID).
		Scan(&st.Status, &st.ConsecutiveFailures, &st.Since, &st.LastCheckedAt, &st.LastLatencyMs, &st.LastMessage)
	if errors.Is(err, sql.ErrNoRows) {
		return st, nil
	}
	return st, err
}

func (s *Store) SaveState(ctx context.Context, monitorID string, st State) error {
	_, err := s.q().ExecContext(ctx, `INSERT INTO monitor_state
		(monitor_id, status, consecutive_failures, since, last_checked_at, last_latency_ms, last_message)
		VALUES (?,?,?,?,?,?,?)
		ON CONFLICT(monitor_id) DO UPDATE SET status=excluded.status,
		consecutive_failures=excluded.consecutive_failures, since=excluded.since,
		last_checked_at=excluded.last_checked_at, last_latency_ms=excluded.last_latency_ms,
		last_message=excluded.last_message`,
		monitorID, st.Status, st.ConsecutiveFailures, st.Since, st.LastCheckedAt, st.LastLatencyMs, st.LastMessage)
	return err
}

func (s *Store) InsertResult(ctx context.Context, monitorID string, ts time.Time, ok bool, latencyMs int, message string) error {
	_, err := s.q().ExecContext(ctx, `INSERT INTO results (monitor_id, ts, ok, latency_ms, message) VALUES (?,?,?,?,?)`,
		monitorID, ts.UnixMilli(), ok, latencyMs, message)
	return err
}

func (s *Store) InsertLocationResult(ctx context.Context, monitorID, location string, ts time.Time, ok bool, latencyMs int) error {
	_, err := s.q().ExecContext(ctx, `INSERT INTO location_results (monitor_id, location, ts, ok, latency_ms) VALUES (?,?,?,?,?)`,
		monitorID, location, ts.UnixMilli(), ok, latencyMs)
	return err
}

// LastOKAt returns the newest successful result's timestamp (ms), or 0.
func (s *Store) LastOKAt(ctx context.Context, monitorID string) (int64, error) {
	var ts sql.NullInt64
	err := s.q().QueryRowContext(ctx, `SELECT max(ts) FROM results WHERE monitor_id = ? AND ok = 1`, monitorID).Scan(&ts)
	return ts.Int64, err
}

type Incident struct {
	ID, Status     string
	StartedAt      int64
	LastNotifiedAt int64
}

// OpenIncidentFor returns the monitor's unresolved incident, or nil.
func (s *Store) OpenIncidentFor(ctx context.Context, monitorID string) (*Incident, error) {
	var inc Incident
	err := s.q().QueryRowContext(ctx, `SELECT id, status, started_at, coalesce(last_notified_at, 0)
		FROM incidents WHERE monitor_id = ? AND status != 'resolved' ORDER BY started_at DESC LIMIT 1`, monitorID).
		Scan(&inc.ID, &inc.Status, &inc.StartedAt, &inc.LastNotifiedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &inc, nil
}

func (s *Store) OpenIncident(ctx context.Context, orgID, monitorID, title, message string, now time.Time) (string, error) {
	id := newID()
	ms := now.UnixMilli()
	return id, s.InTx(ctx, func(s *Store) error {
		if _, err := s.q().ExecContext(ctx, `INSERT INTO incidents (id, organization_id, monitor_id, title, status, started_at, last_notified_at)
			VALUES (?,?,?,?, 'open', ?, ?)`, id, orgID, monitorID, title, ms, ms); err != nil {
			return err
		}
		return addUpdate(ctx, s.q(), id, "open", message, ms)
	})
}

func (s *Store) ResolveIncident(ctx context.Context, incidentID, message string, now time.Time) error {
	ms := now.UnixMilli()
	return s.InTx(ctx, func(s *Store) error {
		if _, err := s.q().ExecContext(ctx, `UPDATE incidents SET status='resolved', resolved_at=? WHERE id=?`, ms, incidentID); err != nil {
			return err
		}
		return addUpdate(ctx, s.q(), incidentID, "resolved", message, ms)
	})
}

func addUpdate(ctx context.Context, q querier, incidentID, status, message string, ms int64) error {
	_, err := q.ExecContext(ctx, `INSERT INTO incident_updates (id, incident_id, source, status, message, created_at)
		VALUES (?,?, 'auto', ?,?,?)`, newID(), incidentID, status, message, ms)
	return err
}

func (s *Store) MarkNotified(ctx context.Context, incidentID string, now time.Time) error {
	_, err := s.q().ExecContext(ctx, `UPDATE incidents SET last_notified_at=? WHERE id=?`, now.UnixMilli(), incidentID)
	return err
}

type Channel struct {
	ID, OrgID, Name, Type string
	Config                json.RawMessage
	Secret                string
	EscalateAfterMinutes  int // 0 = alert at once
}

const channelCols = `id, organization_id, name, type, config, coalesce(secret,''), escalate_after_minutes`

func scanChannel(row interface{ Scan(...any) error }) (Channel, error) {
	var c Channel
	var config string
	err := row.Scan(&c.ID, &c.OrgID, &c.Name, &c.Type, &config, &c.Secret, &c.EscalateAfterMinutes)
	c.Config = json.RawMessage(config)
	return c, err
}

func (s *Store) Channel(ctx context.Context, id string) (Channel, error) {
	return scanChannel(s.q().QueryRowContext(ctx, `SELECT `+channelCols+` FROM notification_channels WHERE id = ?`, id))
}

// ChannelsFor returns the org's channels linked to the monitor directly, by a shared tag, or by "*".
func (s *Store) ChannelsFor(ctx context.Context, m Monitor) ([]Channel, error) {
	rows, err := s.q().QueryContext(ctx, `SELECT `+channelCols+`, tags,
		EXISTS(SELECT 1 FROM monitor_channels mc WHERE mc.channel_id = c.id AND mc.monitor_id = ?)
		FROM notification_channels c WHERE organization_id = ?`, m.ID, m.OrgID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Channel
	for rows.Next() {
		var c Channel
		var config, tagsJSON string
		var linked bool
		if err := rows.Scan(&c.ID, &c.OrgID, &c.Name, &c.Type, &config, &c.Secret, &c.EscalateAfterMinutes, &tagsJSON, &linked); err != nil {
			return nil, err
		}
		c.Config = json.RawMessage(config)
		var tags []string
		_ = json.Unmarshal([]byte(tagsJSON), &tags)
		matches := linked || slices.Contains(tags, "*") ||
			slices.ContainsFunc(tags, func(t string) bool { return slices.Contains(m.Tags, t) })
		if matches {
			out = append(out, c)
		}
	}
	return out, rows.Err()
}

// EscalatedChannels returns the delayed channels already alerted for an incident.
func (s *Store) EscalatedChannels(ctx context.Context, incidentID string) (map[string]bool, error) {
	rows, err := s.q().QueryContext(ctx, `SELECT channel_id FROM incident_escalations WHERE incident_id = ?`, incidentID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]bool{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out[id] = true
	}
	return out, rows.Err()
}

func (s *Store) MarkEscalated(ctx context.Context, incidentID, channelID string, now time.Time) error {
	_, err := s.q().ExecContext(ctx, `INSERT OR IGNORE INTO incident_escalations (incident_id, channel_id, notified_at) VALUES (?,?,?)`,
		incidentID, channelID, now.UnixMilli())
	return err
}

type OutboxItem struct {
	ID        int64
	Kind      string
	ChannelID string
	Payload   json.RawMessage
	Attempts  int
}

func (s *Store) Enqueue(ctx context.Context, kind, channelID string, payload any, at time.Time) error {
	_, err := s.EnqueueID(ctx, kind, channelID, payload, at)
	return err
}

// EnqueueID is Enqueue that returns the outbox row id.
func (s *Store) EnqueueID(ctx context.Context, kind, channelID string, payload any, at time.Time) (int64, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return 0, err
	}
	var ch any
	if channelID != "" {
		ch = channelID
	}
	res, err := s.q().ExecContext(ctx, `INSERT INTO outbox (kind, channel_id, payload, next_attempt_at) VALUES (?,?,?,?)`,
		kind, ch, string(raw), at.UnixMilli())
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

// ReleaseHeld appends text to the body of held notifications and makes them due now.
func (s *Store) ReleaseHeld(ctx context.Context, ids []int64, text string, now time.Time) error {
	for _, id := range ids {
		if _, err := s.q().ExecContext(ctx, `UPDATE outbox SET next_attempt_at = ?,
			payload = json_set(payload, '$.body', coalesce(json_extract(payload, '$.body'), '') || ?)
			WHERE id = ? AND result IS NULL AND attempts = 0`, now.UnixMilli(), text, id); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) InsertSnapshot(ctx context.Context, incidentID, location string, takenAt time.Time, data any) error {
	raw, err := json.Marshal(data)
	if err != nil {
		return err
	}
	_, err = s.q().ExecContext(ctx, `INSERT INTO snapshots (incident_id, location, taken_at, data) VALUES (?,?,?,?)`,
		incidentID, location, takenAt.UnixMilli(), string(raw))
	return err
}

func (s *Store) DueOutbox(ctx context.Context, now time.Time, limit int) ([]OutboxItem, error) {
	rows, err := s.q().QueryContext(ctx, `SELECT id, kind, coalesce(channel_id,''), payload, attempts FROM outbox
		WHERE result IS NULL AND next_attempt_at <= ? ORDER BY next_attempt_at LIMIT ?`, now.UnixMilli(), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []OutboxItem
	for rows.Next() {
		var it OutboxItem
		var payload string
		if err := rows.Scan(&it.ID, &it.Kind, &it.ChannelID, &payload, &it.Attempts); err != nil {
			return nil, err
		}
		it.Payload = json.RawMessage(payload)
		out = append(out, it)
	}
	return out, rows.Err()
}

func (s *Store) RetryOutbox(ctx context.Context, id int64, errMsg string, next time.Time) error {
	_, err := s.q().ExecContext(ctx, `UPDATE outbox SET attempts = attempts + 1, last_error = ?, next_attempt_at = ? WHERE id = ?`,
		errMsg, next.UnixMilli(), id)
	return err
}

// FinishOutbox marks an item "sent" or "failed" (given up).
func (s *Store) FinishOutbox(ctx context.Context, id int64, result, errMsg string) error {
	_, err := s.q().ExecContext(ctx, `UPDATE outbox SET result = ?, last_error = nullif(?, ''), attempts = attempts + 1 WHERE id = ?`,
		result, errMsg, id)
	return err
}

// InMaintenance reports whether a maintenance window covers the monitor at the given time.
func (s *Store) InMaintenance(ctx context.Context, orgID, monitorID string, at time.Time) (bool, error) {
	rows, err := s.q().QueryContext(ctx, `SELECT starts_at, ends_at, repeat, monitor_ids FROM maintenance_windows
		WHERE organization_id = ? AND starts_at <= ?`, orgID, at.UnixMilli())
	if err != nil {
		return false, err
	}
	defer rows.Close()
	for rows.Next() {
		var start, end int64
		var repeat, idsJSON string
		if err := rows.Scan(&start, &end, &repeat, &idsJSON); err != nil {
			return false, err
		}
		var ids []string
		_ = json.Unmarshal([]byte(idsJSON), &ids)
		if (len(ids) == 0 || slices.Contains(ids, monitorID)) && WindowActive(start, end, repeat, at) {
			return true, nil
		}
	}
	return false, rows.Err()
}

// WindowActive reports whether [start,end) (unix ms), optionally repeating daily/weekly, covers at.
func WindowActive(start, end int64, repeat string, at time.Time) bool {
	now := at.UnixMilli()
	if now < start {
		return false
	}
	var period int64
	switch repeat {
	case "daily":
		period = (24 * time.Hour).Milliseconds()
	case "weekly":
		period = (7 * 24 * time.Hour).Milliseconds()
	default:
		return now < end
	}
	return (now-start)%period < end-start
}
