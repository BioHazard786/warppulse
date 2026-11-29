package hostinfo

import (
	"context"
	"encoding/binary"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func fakeProc(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	files := map[string]string{
		"loadavg": "1.50 0.75 0.25 2/345 6789\n",
		"meminfo": "MemTotal:        8000000 kB\nMemFree:          500000 kB\nMemAvailable:    2000000 kB\n",
		"stat":    "cpu  100 0 100 800 0 0 0 0 0 0\ncpu0 50 0 50 400 0 0 0 0 0 0\n",
	}
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

// fakeDocker serves the Docker logs API on a unix socket, multiplexed like a non-TTY container.
func fakeDocker(t *testing.T) string {
	t.Helper()
	sock := filepath.Join(t.TempDir(), "docker.sock")
	ln, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	frame := func(stream byte, s string) []byte {
		h := make([]byte, 8)
		h[0] = stream
		binary.BigEndian.PutUint32(h[4:], uint32(len(s)))
		return append(h, s...)
	}
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/containers/long/logs") {
			w.Write(frame(1, strings.Repeat("x", 5000)+"\n"))
			return
		}
		if !strings.HasSuffix(r.URL.Path, "/containers/api/logs") || r.URL.Query().Get("tail") != "25" {
			http.Error(w, `{"message":"No such container"}`, http.StatusNotFound)
			return
		}
		w.Write(frame(1, "listening on :8080\n"))
		w.Write(frame(2, "panic: out of memory\n"))
	})}
	go srv.Serve(ln)
	t.Cleanup(func() { srv.Close() })
	return sock
}

func TestCollect(t *testing.T) {
	c := &Collector{Proc: fakeProc(t), DiskPath: t.TempDir(), DockerSocket: fakeDocker(t)}
	s := c.Collect(context.Background(), "api")
	if s.Load1 != 1.5 || s.Load15 != 0.25 {
		t.Fatalf("load %+v", s)
	}
	if s.MemTotalMB != 7812 || s.MemUsedPct != 75 {
		t.Fatalf("memory %+v", s)
	}
	if s.DiskUsedPct <= 0 || s.DiskUsedPct > 100 {
		t.Fatalf("disk %+v", s)
	}
	if len(s.Logs) != 2 || s.Logs[1] != "panic: out of memory" {
		t.Fatalf("logs %q", s.Logs)
	}
	if len(s.Errors) != 0 {
		t.Fatalf("errors %v", s.Errors)
	}
	if !strings.Contains(s.Text(), "panic: out of memory") || !strings.Contains(s.Text(), "load 1.50") {
		t.Fatalf("text:\n%s", s.Text())
	}
}

// Long lines would overflow the agent's websocket frame and chat-app message limits.
func TestLongLogLinesAreCut(t *testing.T) {
	s := (&Collector{Proc: fakeProc(t), DiskPath: t.TempDir(), DockerSocket: fakeDocker(t)}).Collect(context.Background(), "long")
	if len(s.Logs) != 1 || len(s.Logs[0]) > 600 {
		t.Fatalf("got %d lines, first %d bytes", len(s.Logs), len(s.Logs[0]))
	}
}

func TestCollectReportsWhatItCouldNotRead(t *testing.T) {
	c := &Collector{Proc: t.TempDir(), DiskPath: "/nonexistent-path", DockerSocket: fakeDocker(t)}
	s := c.Collect(context.Background(), "missing")
	if len(s.Errors) < 3 {
		t.Fatalf("want errors for proc, disk and docker, got %v", s.Errors)
	}
	// No container configured and no socket: logs are simply skipped.
	s = (&Collector{Proc: fakeProc(t), DiskPath: t.TempDir()}).Collect(context.Background(), "")
	if len(s.Errors) != 0 || s.Logs != nil {
		t.Fatalf("%+v", s)
	}
}
