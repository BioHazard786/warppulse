package agenthub_test

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/agent"
	"github.com/BioHazard786/warppulse/engine/internal/agenthub"
	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/discovery"
	"github.com/BioHazard786/warppulse/engine/internal/hostinfo"
	"github.com/BioHazard786/warppulse/engine/internal/secrets"
	"github.com/BioHazard786/warppulse/engine/internal/store"
	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

var quiet = slog.New(slog.NewTextHandler(io.Discard, nil))

func hash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

type fixture struct {
	store *store.Store
	hub   *agenthub.Hub
	srv   *httptest.Server
	box   *secrets.Box
}

func setup(t *testing.T, opts ...func(*agenthub.Hub)) fixture {
	t.Helper()
	s := storetest.New(t)
	org := storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: org})
	storetest.Agent(t, s, "a1", org, "eu", hash("tok-eu"), "m1")
	storetest.Agent(t, s, "a2", org, "us", hash("tok-us"), "m1")
	box := secrets.New("server-key")
	hub := agenthub.New(s, box, quiet)
	for _, o := range opts {
		o(hub)
	}
	srv := httptest.NewServer(hub)
	t.Cleanup(srv.Close)
	return fixture{store: s, hub: hub, srv: srv, box: box}
}

// startAgent connects an agent that answers every check with the given prober.
func (f fixture) startAgent(t *testing.T, token string, p agent.Prober) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	c := &agent.Client{URL: "ws" + strings.TrimPrefix(f.srv.URL, "http"), Token: token, Prober: p, Log: quiet}
	go c.Run(ctx)
}

func waitOnline(t *testing.T, h *agenthub.Hub, ids ...string) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for len(h.Online(ids)) != len(ids) {
		if time.Now().After(deadline) {
			t.Fatalf("agents %v never came online", ids)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

type proberFunc func(ctx context.Context, m store.Monitor) check.Result

func (f proberFunc) Run(ctx context.Context, m store.Monitor) check.Result { return f(ctx, m) }

func answer(ok bool, msg string) proberFunc {
	return func(context.Context, store.Monitor) check.Result {
		return check.Result{OK: ok, LatencyMs: 42, Message: msg}
	}
}

func TestRejectsUnknownToken(t *testing.T) {
	f := setup(t)
	req, _ := http.NewRequest(http.MethodGet, f.srv.URL, nil)
	req.Header.Set("Authorization", "Bearer wrong")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("status %d", resp.StatusCode)
	}
}

func TestCheckRoundTripAndLastSeen(t *testing.T) {
	f := setup(t)
	f.startAgent(t, "tok-eu", answer(true, "200 OK"))
	waitOnline(t, f.hub, "a1")
	if n := storetest.Count(t, f.store, `SELECT count(*) FROM agents WHERE id='a1' AND last_seen_at > 0`); n != 1 {
		t.Fatal("connect should record last_seen_at")
	}
	if got := f.hub.Online([]string{"a1", "a2"}); len(got) != 1 || got[0].Location != "eu" {
		t.Fatalf("online = %+v", got)
	}

	res, err := f.hub.Check(context.Background(), "a1", store.Monitor{ID: "m1", Type: "http", Config: []byte(`{}`)})
	if err != nil || !res.OK || res.LatencyMs != 42 || res.Message != "200 OK" {
		t.Fatalf("got %+v %v", res, err)
	}
	if _, err := f.hub.Check(context.Background(), "a2", store.Monitor{ID: "m1"}); err == nil {
		t.Fatal("offline agent must error")
	}
}

func TestSecretsAreResealedForTheAgent(t *testing.T) {
	f := setup(t)
	got := make(chan string, 1)
	agentBox := secrets.New(hash("tok-eu"))
	f.startAgent(t, "tok-eu", proberFunc(func(_ context.Context, m store.Monitor) check.Result {
		plain, err := agentBox.Open(m.Secret)
		if err != nil {
			got <- "error: " + err.Error()
		} else {
			got <- plain
		}
		return check.Result{OK: true}
	}))
	waitOnline(t, f.hub, "a1")

	sealed, _ := f.box.Seal(`{"headers":{"Authorization":"Bearer x"}}`)
	if _, err := f.hub.Check(context.Background(), "a1", store.Monitor{ID: "m1", Type: "http", Secret: sealed}); err != nil {
		t.Fatal(err)
	}
	if s := <-got; s != `{"headers":{"Authorization":"Bearer x"}}` {
		t.Fatalf("agent saw %q", s)
	}
}

func TestProberQuorum(t *testing.T) {
	m := store.Monitor{ID: "m1", Type: "http", AgentIDs: []string{"a1", "a2"}}
	local := answer(true, "checked locally")

	t.Run("falls back to the engine when no agent is online", func(t *testing.T) {
		f := setup(t)
		res := (&agenthub.Prober{Hub: f.hub, Local: local}).Run(context.Background(), m)
		if !res.OK || !strings.Contains(res.Message, "checked locally") || !strings.Contains(res.Message, "no agent answered") {
			t.Fatalf("got %+v", res)
		}
	})

	t.Run("regional failure is degraded", func(t *testing.T) {
		f := setup(t)
		f.startAgent(t, "tok-eu", answer(true, "200 OK"))
		f.startAgent(t, "tok-us", answer(false, "connection refused"))
		waitOnline(t, f.hub, "a1", "a2")
		res := (&agenthub.Prober{Hub: f.hub, Local: local}).Run(context.Background(), m)
		if !res.OK || !res.Degraded || !strings.Contains(res.Message, "failing from us") {
			t.Fatalf("got %+v", res)
		}
	})

	t.Run("failure everywhere is down", func(t *testing.T) {
		f := setup(t)
		f.startAgent(t, "tok-eu", answer(false, "timeout"))
		f.startAgent(t, "tok-us", answer(false, "connection refused"))
		waitOnline(t, f.hub, "a1", "a2")
		res := (&agenthub.Prober{Hub: f.hub, Local: local}).Run(context.Background(), m)
		if res.OK {
			t.Fatalf("got %+v", res)
		}
	})

	t.Run("monitors without agents run locally", func(t *testing.T) {
		f := setup(t)
		res := (&agenthub.Prober{Hub: f.hub, Local: local}).Run(context.Background(), store.Monitor{ID: "m2"})
		if res.Message != "checked locally" {
			t.Fatalf("got %+v", res)
		}
	})
}

func TestDeletedAgentIsDisconnected(t *testing.T) {
	f := setup(t, func(h *agenthub.Hub) { h.TouchEvery = 20 * time.Millisecond })
	f.startAgent(t, "tok-eu", answer(true, "ok"))
	waitOnline(t, f.hub, "a1")
	storetest.Exec(t, f.store, `DELETE FROM agents WHERE id='a1'`)
	deadline := time.Now().Add(3 * time.Second)
	for len(f.hub.Online([]string{"a1"})) != 0 {
		if time.Now().After(deadline) {
			t.Fatal("deleted agent still connected")
		}
		time.Sleep(10 * time.Millisecond)
	}
}

type fakeCollector struct{}

func (fakeCollector) Collect(_ context.Context, container string) hostinfo.Snapshot {
	return hostinfo.Snapshot{Load1: 4.2, Container: container, Logs: []string{"boom"}}
}

func TestSnapshotsFromAgentsOrLocally(t *testing.T) {
	f := setup(t)
	c := &agent.Client{URL: "ws" + strings.TrimPrefix(f.srv.URL, "http"), Token: "tok-eu",
		Prober: answer(true, "ok"), Snapshots: fakeCollector{}, Log: quiet}
	ctx := t.Context()
	go c.Run(ctx)
	waitOnline(t, f.hub, "a1")

	p := &agenthub.Prober{Hub: f.hub, Local: answer(true, "ok"), LocalSnapshots: fakeCollector{}}
	got := p.Snapshots(context.Background(), store.Monitor{ID: "m1", Container: "api", AgentIDs: []string{"a1", "a2"}})
	if len(got) != 1 || got[0].Location != "eu" || got[0].Load1 != 4.2 || got[0].Container != "api" {
		t.Fatalf("agent snapshots %+v", got)
	}
	local := p.Snapshots(context.Background(), store.Monitor{ID: "m2", Container: "db"})
	if len(local) != 1 || local[0].Location != "engine" || local[0].Container != "db" {
		t.Fatalf("local snapshots %+v", local)
	}
}

func TestAgentDiscoveryCreatesMonitorsCheckedFromIt(t *testing.T) {
	f := setup(t)
	c := &agent.Client{URL: "ws" + strings.TrimPrefix(f.srv.URL, "http"), Token: "tok-eu", Prober: answer(true, "ok"), Log: quiet,
		Discover: func(context.Context) ([]discovery.Container, error) {
			return []discovery.Container{{Names: []string{"/web"}, Labels: map[string]string{"warppulse.url": "https://web.example.com"}}}, nil
		},
		DiscoverEvery: 20 * time.Millisecond}
	ctx := t.Context()
	go c.Run(ctx)

	deadline := time.Now().Add(3 * time.Second)
	for storetest.Count(t, f.store, `SELECT count(*) FROM monitors m JOIN monitor_agents ma ON ma.monitor_id = m.id
		WHERE m.discovered_key = 'agent:a1/web' AND ma.agent_id = 'a1'`) != 1 {
		if time.Now().After(deadline) {
			t.Fatal("discovered monitor never appeared")
		}
		time.Sleep(10 * time.Millisecond)
	}
}
