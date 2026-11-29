package engine

import (
	"strings"
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

func TestMonthlyReports(t *testing.T) {
	s := storetest.New(t)
	storetest.Exec(t, s, `INSERT INTO organization (id, name, slug, created_at) VALUES ('o1','Acme Corp','acme',0)`)
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: "o1"})
	for i, u := range []struct{ id, email, role string }{
		{"u1", "owner@agency.com", "owner"}, {"u2", "ed@agency.com", "editor"}, {"u3", "cto@acme.com", "client"},
	} {
		storetest.Exec(t, s, `INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?,?,?,1,0,0)`, u.id, u.id, u.email)
		storetest.Exec(t, s, `INSERT INTO member (id, organization_id, user_id, role, created_at) VALUES (?,?,?,?,0)`, "mem"+string(rune('a'+i)), "o1", u.id, u.role)
	}
	oct := time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC)
	storetest.Exec(t, s, `INSERT INTO rollups (monitor_id, bucket, ts, total, up) VALUES ('m1','day',?,1000,995)`, oct.UnixMilli())
	storetest.Exec(t, s, `INSERT INTO incidents (id, organization_id, monitor_id, title, status, started_at) VALUES ('i1','o1','m1','x','resolved',?)`, oct.Add(time.Hour).UnixMilli())

	c := &clock{time.Date(2026, 11, 1, 6, 0, 0, 0, time.UTC)}
	e := New(Options{Store: s, Prober: &fakeProber{results: []check.Result{okRes()}}, Notifier: &fakeNotifier{},
		BaseURL: "https://pulse.example", Now: c.now, MonthlyReports: true})
	e.SendMonthlyReports(ctx)
	e.SendMonthlyReports(ctx) // once per month and workspace

	mails := queuedFor(t, e)
	if len(mails) != 2 {
		t.Fatalf("want owner + client (not editor), got %d: %+v", len(mails), mails)
	}
	text := mails[0].Payload["subject"].(string) + mails[0].Payload["body"].(string)
	for _, want := range []string{"Acme Corp", "October 2026", "mon-m1: 99.50%", "1 incident", "https://pulse.example/reports?month=2026-10"} {
		if !strings.Contains(text, want) {
			t.Errorf("mail lacks %q:\n%s", want, text)
		}
	}
	recipients := mails[0].Payload["to"].([]any)[0].(string) + mails[1].Payload["to"].([]any)[0].(string)
	if strings.Contains(recipients, "ed@agency.com") {
		t.Fatalf("editor should not get the client report: %s", recipients)
	}
}
