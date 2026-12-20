package api

import (
	"bufio"
	"context"
	"encoding/json"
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
	"github.com/BioHazard786/warppulse/engine/internal/engine"
	"github.com/BioHazard786/warppulse/engine/internal/hostinfo"
	"github.com/BioHazard786/warppulse/engine/internal/notify"
	"github.com/BioHazard786/warppulse/engine/internal/secrets"
	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

const key = "internal-test-key"

func setup(t *testing.T) (*httptest.Server, *engine.Engine) {
	t.Helper()
	target := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	t.Cleanup(target.Close)
	s := storetest.New(t)
	storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: "o1", Config: `{"url":"` + target.URL + `"}`})
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "p1", OrgID: "o1", Type: "push", PushToken: "tok123"})
	e := engine.New(engine.Options{Store: s, Prober: &check.Checker{}, Notifier: &notify.Sender{}})
	hub := agenthub.New(s, secrets.New("k"), slog.New(slog.DiscardHandler))
	srv := httptest.NewServer(NewRouter(Config{Engine: e, Store: s, InternalKey: key, Agents: hub}))
	t.Cleanup(srv.Close)
	return srv, e
}

func do(t *testing.T, method, url, bearer string) (*http.Response, string) {
	t.Helper()
	req, _ := http.NewRequest(method, url, nil)
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp, string(b)
}

func TestHealthz(t *testing.T) {
	srv, _ := setup(t)
	if resp, _ := do(t, "GET", srv.URL+"/healthz", ""); resp.StatusCode != 200 {
		t.Fatalf("got %d", resp.StatusCode)
	}
}

func TestInternalRoutesNeedKey(t *testing.T) {
	srv, _ := setup(t)
	for _, path := range []string{"/internal/run/m1", "/internal/agents/a1/snapshot", "/internal/events?org=o1", "/metrics"} {
		method := map[bool]string{true: "POST", false: "GET"}[strings.HasPrefix(path, "/internal/run")]
		if resp, _ := do(t, method, srv.URL+path, ""); resp.StatusCode != 401 {
			t.Errorf("%s without key: %d", path, resp.StatusCode)
		}
		if resp, _ := do(t, method, srv.URL+path, "wrong"); resp.StatusCode != 401 {
			t.Errorf("%s wrong key: %d", path, resp.StatusCode)
		}
	}
}

func TestRunNow(t *testing.T) {
	srv, _ := setup(t)
	resp, body := do(t, "POST", srv.URL+"/internal/run/m1", key)
	var r struct {
		OK      bool   `json:"ok"`
		Message string `json:"message"`
	}
	json.Unmarshal([]byte(body), &r)
	if resp.StatusCode != 200 || !r.OK || r.Message != "HTTP 200" {
		t.Fatalf("%d %s", resp.StatusCode, body)
	}
	if resp, _ := do(t, "POST", srv.URL+"/internal/run/nope", key); resp.StatusCode != 404 {
		t.Fatalf("unknown monitor: %d", resp.StatusCode)
	}
}

func TestPush(t *testing.T) {
	srv, _ := setup(t)
	if resp, _ := do(t, "GET", srv.URL+"/push/tok123?msg=nightly+backup", ""); resp.StatusCode != 200 {
		t.Fatalf("push: %d", resp.StatusCode)
	}
	if resp, _ := do(t, "POST", srv.URL+"/push/tok123?status=down", ""); resp.StatusCode != 200 {
		t.Fatalf("push down: %d", resp.StatusCode)
	}
	if resp, _ := do(t, "GET", srv.URL+"/push/unknown", ""); resp.StatusCode != 404 {
		t.Fatalf("unknown token: %d", resp.StatusCode)
	}
	if resp, _ := do(t, "GET", srv.URL+"/push/tok123?status=sideways", ""); resp.StatusCode != 400 {
		t.Fatalf("bad status: %d", resp.StatusCode)
	}
}

func TestEventsStreamFiltersByOrg(t *testing.T) {
	srv, e := setup(t)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "GET", srv.URL+"/internal/events?org=o1", nil)
	req.Header.Set("Authorization", "Bearer "+key)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if ct := resp.Header.Get("Content-Type"); ct != "text/event-stream" {
		t.Fatalf("content type %q", ct)
	}
	r := bufio.NewReader(resp.Body)
	r.ReadString('\n') // ": connected" comment

	e.Events.Publish(engine.Event{Type: "result", MonitorID: "other", OrganizationID: "o2"})
	e.Events.Publish(engine.Event{Type: "result", MonitorID: "m1", OrganizationID: "o1", Status: "up"})
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			t.Fatal(err)
		}
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		if !strings.Contains(line, `"monitorId":"m1"`) {
			t.Fatalf("leaked another org's event: %s", line)
		}
		return
	}
}

func TestEventsRequireOrg(t *testing.T) {
	srv, _ := setup(t)
	if resp, _ := do(t, "GET", srv.URL+"/internal/events", key); resp.StatusCode != 400 {
		t.Fatalf("got %d", resp.StatusCode)
	}
}

func TestMetrics(t *testing.T) {
	srv, _ := setup(t)
	do(t, "POST", srv.URL+"/internal/run/m1", key)
	resp, body := do(t, "GET", srv.URL+"/metrics", key)
	if resp.StatusCode != 200 || !strings.Contains(body, `warppulse_monitors{status="up"} 1`) ||
		!strings.Contains(body, "warppulse_outbox_pending 0") || !strings.Contains(body, "warppulse_incidents_open 0") {
		t.Fatalf("%d\n%s", resp.StatusCode, body)
	}
}

func TestAgentSocketNeedsAgentToken(t *testing.T) {
	srv, _ := setup(t)
	// The internal key is not an agent token.
	for _, bearer := range []string{"", key} {
		if resp, _ := do(t, http.MethodGet, srv.URL+"/agent/ws", bearer); resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("bearer %q: status %d", bearer, resp.StatusCode)
		}
	}
}

type fakeCollector struct{}

func (fakeCollector) Collect(context.Context, string) hostinfo.Snapshot {
	return hostinfo.Snapshot{CPUPct: 37, DiskPath: "/"}
}

func TestAgentSnapshot(t *testing.T) {
	s := storetest.New(t)
	storetest.Org(t, s, "o1")
	storetest.Monitor(t, s, storetest.MonitorOpts{ID: "m1", OrgID: "o1"})
	storetest.Agent(t, s, "a1", "o1", "eu", agenthub.SecretKey("tok-eu"), "m1")
	quiet := slog.New(slog.DiscardHandler)
	hub := agenthub.New(s, secrets.New("k"), quiet)
	srv := httptest.NewServer(NewRouter(Config{Store: s, InternalKey: key, Agents: hub}))
	t.Cleanup(srv.Close)
	url := srv.URL + "/internal/agents/a1/snapshot"

	if resp, body := do(t, "GET", url, key); resp.StatusCode != 404 {
		t.Fatalf("offline agent: %d %s", resp.StatusCode, body)
	}
	c := &agent.Client{URL: "ws" + strings.TrimPrefix(srv.URL, "http") + "/agent/ws", Token: "tok-eu",
		Prober: &check.Checker{}, Snapshots: fakeCollector{}, Log: quiet}
	go c.Run(t.Context())
	for deadline := time.Now().Add(3 * time.Second); len(hub.Online([]string{"a1"})) == 0; time.Sleep(10 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("agent never came online")
		}
	}
	resp, body := do(t, "GET", url, key)
	var got hostinfo.Snapshot
	if err := json.Unmarshal([]byte(body), &got); err != nil || resp.StatusCode != 200 || got.CPUPct != 37 || got.Location != "eu" {
		t.Fatalf("%d %s", resp.StatusCode, body)
	}
}
