package agent_test

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"golang.org/x/net/websocket"

	"github.com/BioHazard786/warppulse/engine/internal/agent"
	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

type up struct{}

func (up) Run(context.Context, store.Monitor) check.Result { return check.Result{OK: true} }

func TestReconnectsWithTokenAfterTheHubDropsIt(t *testing.T) {
	auth := make(chan string, 10)
	// An x/net/websocket server on purpose: new agents must keep working with older hubs.
	srv := httptest.NewServer(websocket.Server{
		Handshake: func(*websocket.Config, *http.Request) error { return nil },
		Handler: func(ws *websocket.Conn) {
			auth <- ws.Request().Header.Get("Authorization")
			ws.Close() // drop every connection straight away
		},
	})
	defer srv.Close()

	ctx, cancel := context.WithCancel(context.Background())
	c := &agent.Client{URL: "ws" + strings.TrimPrefix(srv.URL, "http"), Token: "tok", Prober: up{},
		Log: slog.New(slog.NewTextHandler(io.Discard, nil)), MinBackoff: 10 * time.Millisecond}
	done := make(chan struct{})
	go func() { c.Run(ctx); close(done) }()

	for i := range 2 {
		select {
		case got := <-auth:
			if got != "Bearer tok" {
				t.Fatalf("connection %d sent Authorization %q", i, got)
			}
		case <-time.After(3 * time.Second):
			t.Fatalf("connection %d never came", i)
		}
	}
	cancel()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
		t.Fatal("Run did not return after cancel")
	}
}
