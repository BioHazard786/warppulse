package logger

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/coder/websocket"
)

func TestNewFormats(t *testing.T) {
	var b bytes.Buffer
	New(&b, slog.LevelInfo, "json").Info("hi", "k", 1)
	if !json.Valid(b.Bytes()) {
		t.Fatalf("json format wrote %q", b.String())
	}
	b.Reset()
	New(&b, slog.LevelWarn, "text").Info("hidden")
	if b.Len() != 0 {
		t.Fatalf("level not applied: %q", b.String())
	}
	b.Reset()
	New(&b, slog.LevelInfo, "text").Info("hi")
	if !strings.Contains(b.String(), "hi") || strings.Contains(b.String(), "\x1b[") {
		t.Fatalf("text format to a non-terminal: %q", b.String())
	}
}

// Agents connect through the access log, so the upgrade must still reach the real connection.
func TestMiddlewareKeepsWebsocketUpgrades(t *testing.T) {
	var b bytes.Buffer
	logged := make(chan struct{})
	h := Middleware(New(&b, slog.LevelDebug, "json"), http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		c.Close(websocket.StatusNormalClosure, "")
	}))
	// Server.Close does not wait for hijacked connections, so signal when the log line is out.
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h.ServeHTTP(w, r)
		close(logged)
	}))
	defer srv.Close()
	c, _, err := websocket.Dial(t.Context(), "ws"+strings.TrimPrefix(srv.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	c.Read(t.Context()) // answers the server's close handshake
	c.CloseNow()
	<-logged
	if !strings.Contains(b.String(), `"status":101`) {
		t.Fatalf("log %q", b.String())
	}
}

func TestMiddleware(t *testing.T) {
	var b bytes.Buffer
	h := Middleware(New(&b, slog.LevelDebug, "json"), http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/stream" {
			if err := http.NewResponseController(w).Flush(); err != nil { // SSE must keep working
				t.Error(err)
			}
			return
		}
		http.Error(w, "nope", http.StatusTeapot)
	}))
	for _, path := range []string{"/healthz", "/stream", "/teapot"} {
		h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, path, nil))
	}
	var lines []map[string]any
	for l := range strings.SplitSeq(strings.TrimSpace(b.String()), "\n") {
		var m map[string]any
		if err := json.Unmarshal([]byte(l), &m); err != nil {
			t.Fatalf("%q: %v", l, err)
		}
		lines = append(lines, m)
	}
	if len(lines) != 2 {
		t.Fatalf("want 2 lines (healthz skipped), got %v", lines)
	}
	if lines[0]["msg"] != "GET /stream" || lines[0]["level"] != "DEBUG" || lines[0]["status"] != 200.0 {
		t.Fatalf("success line %v", lines[0])
	}
	if lines[1]["level"] != "WARN" || lines[1]["status"] != 418.0 {
		t.Fatalf("client error line %v", lines[1])
	}
}
