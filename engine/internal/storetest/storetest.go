// Package storetest opens a throwaway database with the web app's real Drizzle
// migrations applied, so engine tests break when the schema drifts.
package storetest

import (
	"context"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/store"
)

func migrationsDir(t *testing.T) string {
	t.Helper()
	dir, _ := os.Getwd()
	for range 6 {
		candidate := filepath.Join(dir, "web", "drizzle")
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
		dir = filepath.Dir(dir)
	}
	t.Fatal("web/drizzle not found above the test directory")
	return ""
}

// Migrate applies every web/drizzle/*.sql file to s.
func Migrate(t *testing.T, s *store.Store) {
	t.Helper()
	dir := migrationsDir(t)
	files, _ := filepath.Glob(filepath.Join(dir, "*.sql"))
	sort.Strings(files)
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		for stmt := range strings.SplitSeq(string(raw), "--> statement-breakpoint") {
			if strings.TrimSpace(stmt) == "" {
				continue
			}
			if _, err := s.DB.Exec(stmt); err != nil {
				t.Fatalf("%s: %v\n%s", filepath.Base(f), err, stmt)
			}
		}
	}
}

// Empty opens an unmigrated database in a temp dir.
func Empty(t *testing.T) *store.Store {
	t.Helper()
	s, err := store.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

// New opens a migrated database in a temp dir.
func New(t *testing.T) *store.Store {
	t.Helper()
	s := Empty(t)
	Migrate(t, s)
	return s
}

func exec(t *testing.T, s *store.Store, q string, args ...any) {
	t.Helper()
	if _, err := s.DB.ExecContext(context.Background(), q, args...); err != nil {
		t.Fatalf("%v\n%s", err, q)
	}
}

func Org(t *testing.T, s *store.Store, id string) string {
	t.Helper()
	exec(t, s, `INSERT INTO organization (id, name, slug, created_at) VALUES (?, ?, ?, ?)`,
		id, id, id, time.Now().UnixMilli())
	return id
}

type MonitorOpts struct {
	ID, OrgID, Type, Config, Tags, PushToken, Secret string
	Interval, Retries, Remind                        int
	Disabled                                         bool
}

func Monitor(t *testing.T, s *store.Store, o MonitorOpts) string {
	t.Helper()
	if o.Type == "" {
		o.Type = "http"
	}
	if o.Config == "" {
		o.Config = `{"url":"http://example.invalid"}`
	}
	if o.Tags == "" {
		o.Tags = "[]"
	}
	if o.Interval == 0 {
		o.Interval = 60
	}
	var push, secret any
	if o.PushToken != "" {
		push = o.PushToken
	}
	if o.Secret != "" {
		secret = o.Secret
	}
	exec(t, s, `INSERT INTO monitors (id, organization_id, name, type, config, tags, push_token, secret,
		interval_seconds, retries, remind_minutes, enabled) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
		o.ID, o.OrgID, "mon-"+o.ID, o.Type, o.Config, o.Tags, push, secret,
		o.Interval, o.Retries, o.Remind, !o.Disabled)
	return o.ID
}

func Channel(t *testing.T, s *store.Store, id, orgID, typ, tags string) string {
	t.Helper()
	if tags == "" {
		tags = "[]"
	}
	exec(t, s, `INSERT INTO notification_channels (id, organization_id, name, type, tags) VALUES (?,?,?,?,?)`,
		id, orgID, "ch-"+id, typ, tags)
	return id
}

func Link(t *testing.T, s *store.Store, monitorID, channelID string) {
	t.Helper()
	exec(t, s, `INSERT INTO monitor_channels (monitor_id, channel_id) VALUES (?, ?)`, monitorID, channelID)
}

func Maintenance(t *testing.T, s *store.Store, orgID string, start, end time.Time, repeat, monitorIDs string) {
	t.Helper()
	if monitorIDs == "" {
		monitorIDs = "[]"
	}
	exec(t, s, `INSERT INTO maintenance_windows (id, organization_id, title, starts_at, ends_at, repeat, monitor_ids)
		VALUES (?,?,?,?,?,?,?)`, start.String(), orgID, "maint", start.UnixMilli(), end.UnixMilli(), repeat, monitorIDs)
}

func Exec(t *testing.T, s *store.Store, q string, args ...any) { exec(t, s, q, args...) }

func Count(t *testing.T, s *store.Store, q string, args ...any) int {
	t.Helper()
	var n int
	if err := s.DB.QueryRow(q, args...).Scan(&n); err != nil {
		t.Fatalf("%v\n%s", err, q)
	}
	return n
}

// Agent inserts an agent whose token hash is tokenHash and assigns it to monitorIDs.
func Agent(t *testing.T, s *store.Store, id, orgID, location, tokenHash string, monitorIDs ...string) string {
	t.Helper()
	exec(t, s, `INSERT INTO agents (id, organization_id, name, location, token_hash) VALUES (?,?,?,?,?)`,
		id, orgID, "agent-"+id, location, tokenHash)
	for _, m := range monitorIDs {
		exec(t, s, `INSERT INTO monitor_agents (monitor_id, agent_id) VALUES (?, ?)`, m, id)
	}
	return id
}
