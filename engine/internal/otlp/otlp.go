// Package otlp pushes monitor gauges to an OpenTelemetry collector over OTLP/HTTP
// with JSON encoding (standard library only; no OTel SDK).
package otlp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type Monitor struct {
	ID, Name, OrgID, Type, Status string
	LatencyMs                     int // < 0 = unknown
}

type Exporter struct {
	Endpoint string            // OTEL_EXPORTER_OTLP_ENDPOINT, e.g. http://collector:4318
	Headers  map[string]string // OTEL_EXPORTER_OTLP_HEADERS
	HTTP     *http.Client
}

// ParseHeaders reads the OTEL_EXPORTER_OTLP_HEADERS format: k=v pairs, comma-separated, values URL-encoded.
func ParseHeaders(s string) map[string]string {
	out := map[string]string{}
	for pair := range strings.SplitSeq(s, ",") {
		k, v, ok := strings.Cut(pair, "=")
		if !ok {
			continue
		}
		if dec, err := url.QueryUnescape(strings.TrimSpace(v)); err == nil {
			v = dec
		}
		out[strings.TrimSpace(k)] = strings.TrimSpace(v)
	}
	return out
}

type kv struct {
	Key   string            `json:"key"`
	Value map[string]string `json:"value"`
}

func str(k, v string) kv { return kv{k, map[string]string{"stringValue": v}} }

type point struct {
	Attributes   []kv   `json:"attributes"`
	TimeUnixNano string `json:"timeUnixNano"`
	AsInt        string `json:"asInt"`
}

type metric struct {
	Name  string `json:"name"`
	Unit  string `json:"unit"`
	Gauge struct {
		DataPoints []point `json:"dataPoints"`
	} `json:"gauge"`
}

// Export sends one gauge per monitor for up (1/0), latency (ms) and status (1 for the current status).
func (e *Exporter) Export(ctx context.Context, now time.Time, monitors []Monitor) error {
	ts := strconv.FormatInt(now.UnixNano(), 10)
	up := metric{Name: "warppulse.monitor.up", Unit: "1"}
	lat := metric{Name: "warppulse.monitor.latency", Unit: "ms"}
	status := metric{Name: "warppulse.monitor.status", Unit: "1"}
	for _, m := range monitors {
		attrs := []kv{str("monitor.id", m.ID), str("monitor.name", m.Name), str("monitor.type", m.Type), str("warppulse.organization.id", m.OrgID)}
		isUp := map[bool]string{true: "1", false: "0"}[m.Status == "up" || m.Status == "degraded"]
		up.Gauge.DataPoints = append(up.Gauge.DataPoints, point{attrs, ts, isUp})
		if m.LatencyMs >= 0 {
			lat.Gauge.DataPoints = append(lat.Gauge.DataPoints, point{attrs, ts, strconv.Itoa(m.LatencyMs)})
		}
		status.Gauge.DataPoints = append(status.Gauge.DataPoints, point{append(attrs, str("monitor.status", m.Status)), ts, "1"})
	}
	body, err := json.Marshal(map[string]any{"resourceMetrics": []any{map[string]any{
		"resource":     map[string]any{"attributes": []kv{str("service.name", "warppulse-engine")}},
		"scopeMetrics": []any{map[string]any{"scope": map[string]string{"name": "warppulse"}, "metrics": []metric{up, lat, status}}},
	}}})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(e.Endpoint, "/")+"/v1/metrics", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range e.Headers {
		req.Header.Set(k, v)
	}
	client := e.HTTP
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		snippet, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return fmt.Errorf("otlp: HTTP %d %s", resp.StatusCode, strings.TrimSpace(string(snippet)))
	}
	return nil
}
