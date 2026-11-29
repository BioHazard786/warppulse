// Package hostinfo takes a "why it died" snapshot of a Linux host: load, CPU, memory,
// disk, and the last log lines of one Docker container. Standard library only: /proc,
// statfs and the Docker API over its unix socket (GET requests only).
package hostinfo

import (
	"bufio"
	"bytes"
	"cmp"
	"context"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

const (
	logLines   = 25
	maxLogLine = 500 // bytes; keeps a snapshot inside the agent's 64 KB websocket frame
)

type Collector struct {
	Proc         string        // default /proc
	DiskPath     string        // filesystem to report, default /
	DockerSocket string        // empty = no container logs
	CPUSample    time.Duration // default 250ms
}

type Snapshot struct {
	Location    string    `json:"location"`
	TakenAt     time.Time `json:"takenAt"`
	Load1       float64   `json:"load1"`
	Load5       float64   `json:"load5"`
	Load15      float64   `json:"load15"`
	CPUPct      int       `json:"cpuPct"`
	MemTotalMB  int       `json:"memTotalMb"`
	MemUsedPct  int       `json:"memUsedPct"`
	DiskPath    string    `json:"diskPath"`
	DiskUsedPct int       `json:"diskUsedPct"`
	Container   string    `json:"container,omitempty"`
	Logs        []string  `json:"logs,omitempty"`
	Errors      []string  `json:"errors,omitempty"`
}

func (c *Collector) Collect(ctx context.Context, container string) Snapshot {
	proc := cmp.Or(c.Proc, "/proc")
	s := Snapshot{TakenAt: time.Now().UTC(), DiskPath: cmp.Or(c.DiskPath, "/"), Container: container}
	fail := func(what string, err error) { s.Errors = append(s.Errors, what+": "+err.Error()) }

	if raw, err := os.ReadFile(filepath.Join(proc, "loadavg")); err != nil {
		fail("load", err)
	} else {
		_, _ = fmt.Sscan(string(raw), &s.Load1, &s.Load5, &s.Load15)
	}
	if total, avail, err := meminfo(filepath.Join(proc, "meminfo")); err != nil {
		fail("memory", err)
	} else if total > 0 {
		s.MemTotalMB = int(total / 1024)
		s.MemUsedPct = int((total - avail) * 100 / total)
	}
	if pct, err := c.cpu(ctx, filepath.Join(proc, "stat")); err != nil {
		fail("cpu", err)
	} else {
		s.CPUPct = pct
	}
	var fs syscall.Statfs_t
	if err := syscall.Statfs(s.DiskPath, &fs); err != nil {
		fail("disk", err)
	} else if fs.Blocks > 0 {
		s.DiskUsedPct = int((fs.Blocks - fs.Bavail) * 100 / fs.Blocks)
	}
	if container != "" && c.DockerSocket != "" {
		logs, err := dockerLogs(ctx, c.DockerSocket, container)
		if err != nil {
			fail("container logs", err)
		}
		s.Logs = logs
	}
	return s
}

// Text is the snapshot as it appears in an alert.
func (s Snapshot) Text() string {
	var b strings.Builder
	if s.Location != "" {
		fmt.Fprintf(&b, "Snapshot from %s:\n", s.Location)
	}
	fmt.Fprintf(&b, "load %.2f %.2f %.2f · cpu %d%% · memory %d%% of %d MB · disk %s %d%%\n",
		s.Load1, s.Load5, s.Load15, s.CPUPct, s.MemUsedPct, s.MemTotalMB, s.DiskPath, s.DiskUsedPct)
	if len(s.Logs) > 0 {
		fmt.Fprintf(&b, "last %d log lines of %s:\n  %s\n", len(s.Logs), s.Container, strings.Join(s.Logs, "\n  "))
	}
	for _, e := range s.Errors {
		fmt.Fprintf(&b, "(%s)\n", e)
	}
	return b.String()
}

func meminfo(path string) (total, avail uint64, err error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0, err
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		fields := strings.Fields(sc.Text())
		if len(fields) < 2 {
			continue
		}
		v, _ := strconv.ParseUint(fields[1], 10, 64)
		switch fields[0] {
		case "MemTotal:":
			total = v
		case "MemAvailable:":
			avail = v
		}
	}
	return total, avail, sc.Err()
}

// cpu samples the aggregate line of /proc/stat twice and returns the busy share.
func (c *Collector) cpu(ctx context.Context, path string) (int, error) {
	read := func() (busy, total uint64, err error) {
		raw, err := os.ReadFile(path)
		if err != nil {
			return 0, 0, err
		}
		line, _, _ := strings.Cut(string(raw), "\n")
		fields := strings.Fields(line)
		for i, f := range fields[1:] {
			v, _ := strconv.ParseUint(f, 10, 64)
			total += v
			if i != 3 && i != 4 { // idle and iowait
				busy += v
			}
		}
		return busy, total, nil
	}
	b1, t1, err := read()
	if err != nil {
		return 0, err
	}
	select {
	case <-ctx.Done():
		return 0, ctx.Err()
	case <-time.After(cmp.Or(c.CPUSample, 250*time.Millisecond)):
	}
	b2, t2, err := read()
	if err != nil || t2 <= t1 {
		return 0, err
	}
	return int((b2 - b1) * 100 / (t2 - t1)), nil
}

// DockerGet sends a GET to the Docker API over its unix socket and returns the body (max 1 MB).
func DockerGet(ctx context.Context, socket, path string) ([]byte, error) {
	// A throwaway Transport with keep-alives would leak its idle connection and goroutines.
	client := &http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{
		DisableKeepAlives: true,
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, "unix", socket)
		},
	}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://docker"+path, nil)
	if err != nil {
		return nil, err
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("docker: HTTP %d %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	return raw, nil
}

func dockerLogs(ctx context.Context, socket, container string) ([]string, error) {
	raw, err := DockerGet(ctx, socket, "/containers/"+url.PathEscape(container)+"/logs?stdout=1&stderr=1&tail="+strconv.Itoa(logLines))
	if err != nil {
		return nil, err
	}
	lines := strings.Split(strings.TrimRight(demux(raw), "\n"), "\n")
	for i, l := range lines {
		if len(l) > maxLogLine {
			lines[i] = strings.ToValidUTF8(l[:maxLogLine], "") + "…"
		}
	}
	return lines, nil
}

// demux strips Docker's 8-byte stream headers (non-TTY containers); TTY output is passed through.
func demux(raw []byte) string {
	if len(raw) < 8 || raw[0] > 2 || !bytes.Equal(raw[1:4], []byte{0, 0, 0}) {
		return string(raw)
	}
	var out bytes.Buffer
	for len(raw) >= 8 {
		n := int(binary.BigEndian.Uint32(raw[4:8]))
		raw = raw[8:]
		n = min(n, len(raw))
		out.Write(raw[:n])
		raw = raw[n:]
	}
	return out.String()
}
