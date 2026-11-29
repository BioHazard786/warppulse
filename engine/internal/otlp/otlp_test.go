package otlp

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestExportSendsOTLPJSON(t *testing.T) {
	var got map[string]any
	var auth, path, ctype string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path, auth, ctype = r.URL.Path, r.Header.Get("Authorization"), r.Header.Get("Content-Type")
		b, _ := io.ReadAll(r.Body)
		json.Unmarshal(b, &got)
	}))
	defer srv.Close()

	ex := &Exporter{Endpoint: srv.URL + "/", Headers: ParseHeaders("Authorization=Bearer%20abc, x-team = ops")}
	err := ex.Export(context.Background(), time.Unix(1_700_000_000, 0), []Monitor{
		{ID: "m1", Name: "API", OrgID: "o1", Type: "http", Status: "up", LatencyMs: 42},
		{ID: "m2", Name: "DB", OrgID: "o1", Type: "tcp", Status: "down", LatencyMs: -1},
	})
	if err != nil {
		t.Fatal(err)
	}
	if path != "/v1/metrics" || auth != "Bearer abc" || ctype != "application/json" {
		t.Fatalf("request %s %q %q", path, auth, ctype)
	}
	metrics := got["resourceMetrics"].([]any)[0].(map[string]any)["scopeMetrics"].([]any)[0].(map[string]any)["metrics"].([]any)
	byName := map[string]map[string]any{}
	for _, m := range metrics {
		mm := m.(map[string]any)
		byName[mm["name"].(string)] = mm
	}
	up := byName["warppulse.monitor.up"]["gauge"].(map[string]any)["dataPoints"].([]any)
	if len(up) != 2 || up[0].(map[string]any)["asInt"] != "1" || up[1].(map[string]any)["asInt"] != "0" {
		t.Fatalf("up points %v", up)
	}
	if up[0].(map[string]any)["timeUnixNano"] != "1700000000000000000" {
		t.Fatalf("time %v", up[0])
	}
	lat := byName["warppulse.monitor.latency"]["gauge"].(map[string]any)["dataPoints"].([]any)
	if len(lat) != 1 { // a monitor without a latency has no latency point
		t.Fatalf("latency points %v", lat)
	}
	attrs, _ := json.Marshal(up[0].(map[string]any)["attributes"])
	for _, want := range []string{`"monitor.name"`, `"API"`, `"warppulse.organization.id"`} {
		if !json.Valid(attrs) || !contains(string(attrs), want) {
			t.Fatalf("attributes %s lack %s", attrs, want)
		}
	}
}

func TestExportReportsReceiverErrors(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusUnauthorized) }))
	defer srv.Close()
	if err := (&Exporter{Endpoint: srv.URL}).Export(context.Background(), time.Now(), nil); err == nil {
		t.Fatal("want error on 401")
	}
}

func contains(s, sub string) bool { return strings.Contains(s, sub) }
