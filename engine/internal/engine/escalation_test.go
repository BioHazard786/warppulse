package engine

import (
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

func alertsByChannel(t *testing.T, e *Engine) map[string][]string {
	t.Helper()
	rows, err := e.store.DB.Query(`SELECT channel_id, json_extract(payload, '$.event') FROM outbox WHERE kind = 'notify' ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	out := map[string][]string{}
	for rows.Next() {
		var ch, ev string
		rows.Scan(&ch, &ev)
		out[ch] = append(out[ch], ev)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestEscalation(t *testing.T) {
	e, s, c, m := setup(t, storetest.MonitorOpts{}) // c1: alerts at once
	storetest.Channel(t, s, "pager", "o1", "webhook", "")
	storetest.Link(t, s, "m1", "pager")
	storetest.Exec(t, s, `UPDATE notification_channels SET escalate_after_minutes = 10 WHERE id = 'pager'`)

	e.Process(ctx, m, badRes())
	if got := alertsByChannel(t, e); len(got["c1"]) != 1 || len(got["pager"]) != 0 {
		t.Fatalf("on open: %v", got)
	}
	c.advance(5 * time.Minute)
	e.Process(ctx, m, badRes())
	if got := alertsByChannel(t, e); len(got["pager"]) != 0 {
		t.Fatalf("escalated too early: %v", got)
	}
	c.advance(6 * time.Minute)
	e.Process(ctx, m, badRes())
	e.Process(ctx, m, badRes())
	if got := alertsByChannel(t, e); len(got["pager"]) != 1 || got["pager"][0] != "incident.escalated" {
		t.Fatalf("after 11 min: %v", got)
	}
	e.Process(ctx, m, okRes())
	got := alertsByChannel(t, e)
	if got["c1"][len(got["c1"])-1] != "incident.resolved" || got["pager"][len(got["pager"])-1] != "incident.resolved" {
		t.Fatalf("resolve must reach both: %v", got)
	}
}

func TestAcknowledgedIncidentDoesNotEscalate(t *testing.T) {
	e, s, c, m := setup(t, storetest.MonitorOpts{})
	storetest.Channel(t, s, "pager", "o1", "webhook", "")
	storetest.Link(t, s, "m1", "pager")
	storetest.Exec(t, s, `UPDATE notification_channels SET escalate_after_minutes = 10 WHERE id = 'pager'`)
	e.Process(ctx, m, badRes())
	storetest.Exec(t, s, `UPDATE incidents SET status = 'acknowledged'`)
	c.advance(20 * time.Minute)
	e.Process(ctx, m, badRes())
	e.Process(ctx, m, okRes())
	if got := alertsByChannel(t, e); len(got["pager"]) != 0 {
		t.Fatalf("pager must stay quiet: %v", got)
	}
}
