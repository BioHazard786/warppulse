package notify

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/BioHazard786/warppulse/engine/internal/secrets"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

var ctx = context.Background()

var msg = Message{
	Event: "incident.opened", Status: "down", Title: "API is down", Body: "HTTP 500",
	MonitorID: "m1", MonitorName: "API", IncidentID: "i1", URL: "https://pulse.example/monitors/m1",
	Timestamp: time.UnixMilli(1_700_000_000_000).UTC(),
}

type captured struct {
	path, query string
	header      http.Header
	body        string
}

func recorder(t *testing.T, status int) (*httptest.Server, chan captured) {
	t.Helper()
	got := make(chan captured, 1)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		got <- captured{r.URL.Path, r.URL.RawQuery, r.Header, string(b)}
		w.WriteHeader(status)
		io.WriteString(w, "receiver says no")
	}))
	t.Cleanup(srv.Close)
	return srv, got
}

func channel(t *testing.T, box *secrets.Box, typ, config, secret string) store.Channel {
	t.Helper()
	env := ""
	if secret != "" {
		env, _ = box.Seal(secret)
	}
	if config == "" {
		config = "{}"
	}
	return store.Channel{ID: "c1", Type: typ, Config: json.RawMessage(config), Secret: env}
}

func TestSignMatchesSharedFixture(t *testing.T) {
	raw, _ := os.ReadFile("../../../protocol/fixtures/webhook-signature.json")
	var f struct{ Secret, Timestamp, Body, Signature string }
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatal(err)
	}
	if got := Sign(f.Secret, f.Timestamp, []byte(f.Body)); got != f.Signature {
		t.Fatalf("got %s want %s", got, f.Signature)
	}
}

func TestWebhookSignedJSON(t *testing.T) {
	box := secrets.New("k")
	srv, got := recorder(t, 204)
	s := &Sender{Secrets: box}
	ch := channel(t, box, "webhook", "", `{"url":"`+srv.URL+`/hook","signingSecret":"sss"}`)
	if err := s.Send(ctx, ch, msg); err != nil {
		t.Fatal(err)
	}
	c := <-got
	var payload Message
	if err := json.Unmarshal([]byte(c.body), &payload); err != nil || payload.IncidentID != "i1" || payload.Event != "incident.opened" {
		t.Fatalf("payload %s %v", c.body, err)
	}
	ts := c.header.Get("X-Warppulse-Timestamp")
	if c.header.Get("X-Warppulse-Signature") != Sign("sss", ts, []byte(c.body)) || c.header.Get("X-Warppulse-Event") != "incident.opened" {
		t.Fatalf("bad signature headers %v", c.header)
	}
}

func TestTelegram(t *testing.T) {
	box := secrets.New("k")
	srv, got := recorder(t, 200)
	s := &Sender{Secrets: box, TelegramAPI: srv.URL}
	if err := s.Send(ctx, channel(t, box, "telegram", `{"chatId":"-100123"}`, `{"botToken":"42:abc"}`), msg); err != nil {
		t.Fatal(err)
	}
	c := <-got
	if c.path != "/bot42:abc/sendMessage" || !strings.Contains(c.body, `"chat_id":"-100123"`) || !strings.Contains(c.body, "API is down") {
		t.Fatalf("got %+v", c)
	}
}

func TestTelegramCutsLongMessages(t *testing.T) {
	box := secrets.New("k")
	srv, got := recorder(t, 200)
	long := msg
	long.Body = strings.Repeat("é", 5000)
	if err := (&Sender{Secrets: box, TelegramAPI: srv.URL}).Send(ctx, channel(t, box, "telegram", `{"chatId":"1"}`, `{"botToken":"42:abc"}`), long); err != nil {
		t.Fatal(err)
	}
	var body struct{ Text string }
	json.Unmarshal([]byte((<-got).body), &body)
	if n := utf8.RuneCountInString(body.Text); n > 4096 || !utf8.ValidString(body.Text) {
		t.Fatalf("text is %d runes, valid utf8 %v", n, utf8.ValidString(body.Text))
	}
}

func TestEmailGivesUpOnASilentServer(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	hold := make(chan struct{})
	t.Cleanup(func() { close(hold); ln.Close() })
	go func() {
		if c, err := ln.Accept(); err == nil {
			<-hold // never greet
			c.Close()
		}
	}()
	host, port, _ := net.SplitHostPort(ln.Addr().String())
	s := &Sender{SMTP: SMTPConfig{Host: host, Port: port, From: "a@x.com"}}
	tctx, cancel := context.WithTimeout(ctx, 200*time.Millisecond)
	defer cancel()
	errc := make(chan error, 1)
	go func() { errc <- s.Email(tctx, []string{"b@x.com"}, "s", "b", nil) }()
	select {
	case err := <-errc:
		if err == nil {
			t.Fatal("want a timeout error")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("Email ignored its context deadline")
	}
}

func TestDiscordAndSlack(t *testing.T) {
	box := secrets.New("k")
	for typ, want := range map[string]string{"discord": `"embeds"`, "slack": `"text"`} {
		srv, got := recorder(t, 200)
		s := &Sender{Secrets: box}
		if err := s.Send(ctx, channel(t, box, typ, "", `{"webhookUrl":"`+srv.URL+`/x"}`), msg); err != nil {
			t.Fatalf("%s: %v", typ, err)
		}
		if c := <-got; !strings.Contains(c.body, want) || !strings.Contains(c.body, "API is down") {
			t.Fatalf("%s body %s", typ, c.body)
		}
	}
}

func TestNtfy(t *testing.T) {
	box := secrets.New("k")
	srv, got := recorder(t, 200)
	s := &Sender{Secrets: box}
	ch := channel(t, box, "ntfy", `{"server":"`+srv.URL+`","topic":"ops"}`, `{"token":"tk_1"}`)
	if err := s.Send(ctx, ch, msg); err != nil {
		t.Fatal(err)
	}
	c := <-got
	if c.path != "/ops" || c.header.Get("Title") != "API is down" || c.header.Get("Priority") != "5" ||
		c.header.Get("Authorization") != "Bearer tk_1" || c.header.Get("Click") != msg.URL {
		t.Fatalf("got %+v", c)
	}
}

func TestNon2xxIsAnError(t *testing.T) {
	box := secrets.New("k")
	srv, _ := recorder(t, 500)
	s := &Sender{Secrets: box}
	err := s.Send(ctx, channel(t, box, "slack", "", `{"webhookUrl":"`+srv.URL+`"}`), msg)
	if err == nil || !strings.Contains(err.Error(), "500") || !strings.Contains(err.Error(), "receiver says no") {
		t.Fatalf("got %v", err)
	}
}

func TestMissingSecretIsAnError(t *testing.T) {
	s := &Sender{Secrets: secrets.New("k")}
	if err := s.Send(ctx, channel(t, s.Secrets, "telegram", `{"chatId":"1"}`, ""), msg); err == nil {
		t.Fatal("expected error for missing bot token")
	}
	if err := s.Send(ctx, store.Channel{Type: "carrier-pigeon"}, msg); err == nil {
		t.Fatal("expected error for unknown type")
	}
}

// fakeSMTP accepts one plain-text session and returns the DATA section.
func fakeSMTP(t *testing.T) (string, chan string) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	data := make(chan string, 1)
	go func() {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		r := bufio.NewReader(conn)
		reply := func(s string) { io.WriteString(conn, s+"\r\n") }
		reply("220 fake")
		var body strings.Builder
		inData := false
		for {
			line, err := r.ReadString('\n')
			if err != nil {
				return
			}
			if inData {
				if line == ".\r\n" {
					inData = false
					data <- body.String()
					reply("250 queued")
					continue
				}
				body.WriteString(line)
				continue
			}
			switch cmd := strings.ToUpper(strings.TrimSpace(line)); {
			case strings.HasPrefix(cmd, "EHLO"), strings.HasPrefix(cmd, "HELO"):
				reply("250 fake")
			case cmd == "DATA":
				inData = true
				reply("354 go")
			case cmd == "QUIT":
				reply("221 bye")
				return
			default:
				reply("250 ok")
			}
		}
	}()
	return ln.Addr().String(), data
}

func TestEmailChannelAndDirectEmail(t *testing.T) {
	addr, data := fakeSMTP(t)
	host, port, _ := net.SplitHostPort(addr)
	s := &Sender{Secrets: secrets.New("k"), SMTP: SMTPConfig{Host: host, Port: port, From: "pulse@example.com"}}
	if err := s.Send(ctx, store.Channel{Type: "email", Config: json.RawMessage(`{"to":"a@x.com, b@x.com"}`)}, msg); err != nil {
		t.Fatal(err)
	}
	got := <-data
	for _, want := range []string{"To: a@x.com, b@x.com", "From: pulse@example.com", "Subject: API is down", "HTTP 500", msg.URL} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %q in\n%s", want, got)
		}
	}
}

func TestEmailWithoutSMTPConfigured(t *testing.T) {
	s := &Sender{}
	if err := s.Email(ctx, []string{"a@x.com"}, "s", "b", nil); err == nil || !strings.Contains(err.Error(), "SMTP") {
		t.Fatalf("got %v", err)
	}
}

func TestEmailHeadersAndNoInjection(t *testing.T) {
	addr, data := fakeSMTP(t)
	host, port, _ := net.SplitHostPort(addr)
	s := &Sender{SMTP: SMTPConfig{Host: host, Port: port, From: "pulse@example.com"}}
	err := s.Email(ctx, []string{"a@x.com"}, "Acme\r\nBcc: evil@x.com", "hi",
		map[string]string{"List-Unsubscribe": "<https://pulse.example/u?token=t>\r\nBcc: evil@x.com"})
	if err != nil {
		t.Fatal(err)
	}
	got := <-data
	if !strings.Contains(got, "List-Unsubscribe: <https://pulse.example/u?token=t>") {
		t.Fatalf("header missing:\n%s", got)
	}
	if strings.Contains(got, "\r\nBcc:") {
		t.Fatalf("header injection:\n%s", got)
	}
}

func TestPublicWebhookRefusesPrivateTargets(t *testing.T) {
	hit := false
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { hit = true }))
	defer srv.Close()
	err := (&Sender{}).PublicWebhook(ctx, srv.URL, []byte(`{}`))
	if err == nil || hit {
		t.Fatalf("loopback webhook must be refused: err=%v hit=%v", err, hit)
	}
}

func TestPlainSecretWithoutBox(t *testing.T) {
	srv, got := recorder(t, http.StatusOK)
	// The agent watchdog has no secret key: its channel secret is plain JSON.
	ch := store.Channel{Type: "slack", Config: json.RawMessage(`{}`), Secret: `{"webhookUrl":"` + srv.URL + `/hook"}`}
	if err := (&Sender{}).Send(ctx, ch, msg); err != nil {
		t.Fatal(err)
	}
	if c := <-got; c.path != "/hook" {
		t.Fatalf("got %+v", c)
	}
}
