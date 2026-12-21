package check

import (
	"context"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/BioHazard786/warppulse/engine/internal/secrets"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

var ctx = context.Background()

func mon(typ string, cfg any) store.Monitor {
	raw, _ := json.Marshal(cfg)
	return store.Monitor{ID: "m", Type: typ, Config: raw, TimeoutSeconds: 2}
}

func run(t *testing.T, c *Checker, m store.Monitor) Result {
	t.Helper()
	return c.Run(ctx, m)
}

func TestHTTP(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/ok":
			fmt.Fprint(w, `{"data":{"status":"ok","items":[{"name":"db"}]}} hello world`)
		case "/json":
			fmt.Fprint(w, `{"data":{"status":"ok","items":[{"name":"db"}]}}`)
		case "/500":
			w.WriteHeader(500)
		case "/nf500":
			w.Header().Set("X-Nf-Request-Id", "abc")
			w.WriteHeader(500)
			fmt.Fprint(w, "  This function\n has crashed  ")
		case "/html500":
			w.Header().Set("Content-Type", "text/html")
			w.WriteHeader(500)
			fmt.Fprint(w, "<!doctype html><html><head><TITLE>Oops</TITLE></head><body>long markup</body></html>")
		case "/long500":
			w.WriteHeader(500)
			fmt.Fprint(w, "a"+strings.Repeat("é", 600)) // odd offset: byte 200 falls mid-rune
		case "/404":
			w.WriteHeader(404)
		case "/slow":
			time.Sleep(60 * time.Millisecond)
		case "/hang":
			time.Sleep(3 * time.Second)
		case "/redirect":
			http.Redirect(w, r, "/ok", http.StatusFound)
		case "/echo":
			body, _ := io.ReadAll(r.Body)
			if r.Method != "POST" || string(body) != "ping" || r.Header.Get("X-Plain") != "1" || r.Header.Get("Authorization") != "Bearer s3cret" {
				w.WriteHeader(400)
			}
		}
	}))
	defer srv.Close()

	box := secrets.New("k")
	secret, _ := box.Seal(`{"headers":{"Authorization":"Bearer s3cret"}}`)
	echo := mon("http", map[string]any{"url": srv.URL + "/echo", "method": "POST", "body": "ping", "headers": map[string]string{"X-Plain": "1"}})
	echo.Secret = secret

	cases := []struct {
		name         string
		m            store.Monitor
		ok, degraded bool
		msg          string
	}{
		{"200", mon("http", map[string]any{"url": srv.URL + "/ok"}), true, false, "HTTP 200"},
		{"500 fails", mon("http", map[string]any{"url": srv.URL + "/500"}), false, false, "HTTP 500"},
		{"accepted 404", mon("http", map[string]any{"url": srv.URL + "/404", "acceptStatus": "200-299,404"}), true, false, "HTTP 404"},
		{"keyword found", mon("http", map[string]any{"url": srv.URL + "/ok", "keyword": "hello"}), true, false, ""},
		{"keyword missing", mon("http", map[string]any{"url": srv.URL + "/ok", "keyword": "nope"}), false, false, `keyword "nope" not found`},
		{"keyword inverted", mon("http", map[string]any{"url": srv.URL + "/ok", "keyword": "hello", "keywordInvert": true}), false, false, `keyword "hello" found`},
		{"json path match", mon("http", map[string]any{"url": srv.URL + "/json", "jsonPath": "data.items.0.name", "jsonExpected": "db"}), true, false, ""},
		{"json path mismatch", mon("http", map[string]any{"url": srv.URL + "/json", "jsonPath": "data.status", "jsonExpected": "down"}), false, false, `data.status = "ok"`},
		{"slow is degraded", mon("http", map[string]any{"url": srv.URL + "/slow", "maxLatencyMs": 10}), true, true, "slower than 10ms"},
		{"timeout", mon("http", map[string]any{"url": srv.URL + "/hang"}), false, false, "timeout"},
		{"no follow", mon("http", map[string]any{"url": srv.URL + "/redirect", "followRedirects": false}), false, false, "HTTP 302"},
		{"follow", mon("http", map[string]any{"url": srv.URL + "/redirect"}), true, false, "HTTP 200"},
		{"secret + plain headers", echo, true, false, ""},
		{"bad url", mon("http", map[string]any{"url": "::nope"}), false, false, ""},
	}
	c := &Checker{Secrets: box}

	t.Run("failure details", func(t *testing.T) {
		r := run(t, c, mon("http", map[string]any{"url": srv.URL + "/nf500"}))
		if r.Message != `HTTP 500 (x-nf-request-id abc, "This function has crashed")` {
			t.Fatalf("request id + excerpt: %q", r.Message)
		}
		r = run(t, c, mon("http", map[string]any{"url": srv.URL + "/html500"}))
		if r.Message != `HTTP 500 ("Oops")` {
			t.Fatalf("html keeps only the title: %q", r.Message)
		}
		r = run(t, c, mon("http", map[string]any{"url": srv.URL + "/long500"}))
		if len(r.Message) > 300 || !utf8.ValidString(r.Message) || !strings.HasSuffix(r.Message, `…")`) {
			t.Fatalf("excerpt must be capped on a rune boundary: %d bytes %q", len(r.Message), r.Message)
		}
	})

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := run(t, c, tc.m)
			if r.OK != tc.ok || r.Degraded != tc.degraded || !strings.Contains(r.Message, tc.msg) {
				t.Fatalf("got %+v", r)
			}
		})
	}
}

func TestHTTPSelfSignedTLS(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	defer srv.Close()
	c := &Checker{}
	if r := run(t, c, mon("http", map[string]any{"url": srv.URL})); r.OK {
		t.Fatalf("self-signed cert must fail by default: %+v", r)
	}
	if r := run(t, c, mon("http", map[string]any{"url": srv.URL, "ignoreTls": true})); !r.OK {
		t.Fatalf("ignoreTls should pass: %+v", r)
	}
}

func TestBlockPrivateTargets(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	defer srv.Close()
	c := &Checker{BlockPrivate: true}
	for _, m := range []store.Monitor{
		mon("http", map[string]any{"url": srv.URL}),
		mon("tcp", map[string]any{"host": "127.0.0.1", "port": 22}),
		mon("ping", map[string]any{"host": "localhost"}),
	} {
		if r := run(t, c, m); r.OK || !strings.Contains(r.Message, "private") {
			t.Errorf("%s: expected private-target block, got %+v", m.Type, r)
		}
	}
}

func TestTCP(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	c := &Checker{}
	if r := run(t, c, mon("tcp", map[string]any{"host": "127.0.0.1", "port": port})); !r.OK {
		t.Fatalf("open port: %+v", r)
	}
	ln.Close()
	if r := run(t, c, mon("tcp", map[string]any{"host": "127.0.0.1", "port": port})); r.OK {
		t.Fatalf("closed port: %+v", r)
	}
}

func TestDNS(t *testing.T) {
	c := &Checker{}
	if r := run(t, c, mon("dns", map[string]any{"host": "localhost", "recordType": "A", "expected": "127.0.0.1"})); !r.OK {
		t.Fatalf("localhost A: %+v", r)
	}
	if r := run(t, c, mon("dns", map[string]any{"host": "localhost", "recordType": "A", "expected": "10.9.9.9"})); r.OK {
		t.Fatalf("expected mismatch: %+v", r)
	}
	if r := run(t, c, mon("dns", map[string]any{"host": "localhost", "recordType": "BOGUS"})); r.OK || !strings.Contains(r.Message, "record type") {
		t.Fatalf("bad type: %+v", r)
	}
}

// IPv6 transition addresses carry an IPv4 address that the network routes to.
func TestIsPrivateSeesEmbeddedIPv4(t *testing.T) {
	for _, s := range []string{"64:ff9b::a00:1", "64:ff9b::7f00:1", "2002:c0a8:101::1", "0.1.2.3", "64:ff9b:1::1"} {
		if !isPrivate(netip.MustParseAddr(s)) {
			t.Errorf("%s should be private", s)
		}
	}
	for _, s := range []string{"64:ff9b::808:808", "2002:808:808::1", "8.8.8.8", "2606:4700::1111"} {
		if isPrivate(netip.MustParseAddr(s)) {
			t.Errorf("%s should be public", s)
		}
	}
}

func TestDNSResolverIsBlockedWhenPrivate(t *testing.T) {
	r := run(t, &Checker{BlockPrivate: true}, mon("dns", map[string]any{"host": "example.com", "resolver": "127.0.0.1:53"}))
	if r.OK || !strings.Contains(r.Message, "private") {
		t.Fatalf("%+v", r)
	}
}

func TestTLSExpiry(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	defer srv.Close()
	addr := srv.Listener.Addr().(*net.TCPAddr)
	pool := x509.NewCertPool()
	pool.AddCert(srv.Certificate())
	notAfter := srv.Certificate().NotAfter
	m := mon("tls", map[string]any{"host": "127.0.0.1", "port": addr.Port, "warnDays": 14})

	c := &Checker{RootCAs: pool, Now: func() time.Time { return notAfter.Add(-30 * 24 * time.Hour) }}
	if r := run(t, c, m); !r.OK || !strings.Contains(r.Message, "expires in 30 days") {
		t.Fatalf("valid cert: %+v", r)
	}
	c.Now = func() time.Time { return notAfter.Add(-5 * 24 * time.Hour) }
	if r := run(t, c, m); r.OK || !strings.Contains(r.Message, "expires in 5 days") {
		t.Fatalf("expiring cert: %+v", r)
	}
	c.Now = func() time.Time { return notAfter.Add(24 * time.Hour) }
	if r := run(t, c, m); r.OK {
		t.Fatalf("expired cert: %+v", r)
	}
}

func TestDomainExpiryRDAP(t *testing.T) {
	expiry := time.Date(2027, 3, 1, 0, 0, 0, 0, time.UTC)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/domain/example.com" {
			w.WriteHeader(404)
			return
		}
		fmt.Fprintf(w, `{"events":[{"eventAction":"registration","eventDate":"2000-01-01T00:00:00Z"},{"eventAction":"expiration","eventDate":%q}]}`, expiry.Format(time.RFC3339))
	}))
	defer srv.Close()
	c := &Checker{RDAPBase: srv.URL, Now: func() time.Time { return expiry.Add(-60 * 24 * time.Hour) }}
	m := mon("domain", map[string]any{"domain": "example.com", "warnDays": 30})
	if r := run(t, c, m); !r.OK || !strings.Contains(r.Message, "expires in 60 days") {
		t.Fatalf("far expiry: %+v", r)
	}
	c.Now = func() time.Time { return expiry.Add(-10 * 24 * time.Hour) }
	if r := run(t, c, m); r.OK {
		t.Fatalf("near expiry should fail: %+v", r)
	}
	if r := run(t, c, mon("domain", map[string]any{"domain": "unknown.com"})); r.OK {
		t.Fatalf("rdap 404 should fail: %+v", r)
	}
}

func TestPing(t *testing.T) {
	r := run(t, &Checker{}, mon("ping", map[string]any{"host": "127.0.0.1"}))
	if strings.Contains(r.Message, "permission") || strings.Contains(r.Message, "not permitted") {
		t.Skip("unprivileged ICMP disabled (net.ipv4.ping_group_range)")
	}
	if !r.OK {
		t.Fatalf("ping localhost: %+v", r)
	}
}

func TestUnknownAndPushTypes(t *testing.T) {
	c := &Checker{}
	if r := run(t, c, mon("gopher", map[string]any{})); r.OK {
		t.Fatal("unknown type must fail")
	}
	if r := run(t, c, mon("push", map[string]any{})); r.OK {
		t.Fatal("push monitors are passive and cannot be actively checked")
	}
}

func TestJSONPathLookup(t *testing.T) {
	var doc any
	_ = json.Unmarshal([]byte(`{"a":{"b":[10,{"c":true}]},"n":1.5}`), &doc)
	cases := map[string]string{"a.b.0": "10", "a.b.1.c": "true", "n": "1.5", "a.x": "<missing>", "a.b.9": "<missing>"}
	for path, want := range cases {
		if got := lookup(doc, path); got != want {
			t.Errorf("%s: got %q want %q", path, got, want)
		}
	}
}
