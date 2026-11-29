// Package notify delivers one message to one notification channel.
package notify

import (
	"bytes"
	"cmp"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net"
	"net/http"
	"net/smtp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/secrets"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

// Message is also the outbox "notify" payload and the webhook body (protocol/PROTOCOL.md).
type Message struct {
	Event       string    `json:"event"` // incident.opened | incident.resolved | incident.reminder | test
	Status      string    `json:"status,omitempty"`
	Title       string    `json:"title"`
	Body        string    `json:"body"`
	MonitorID   string    `json:"monitorId,omitempty"`
	MonitorName string    `json:"monitorName,omitempty"`
	IncidentID  string    `json:"incidentId,omitempty"`
	URL         string    `json:"url,omitempty"`
	Timestamp   time.Time `json:"timestamp"`
}

type SMTPConfig struct {
	Host, Port, Username, Password, From string
}

type Sender struct {
	Secrets     *secrets.Box
	HTTP        *http.Client
	TelegramAPI string // default https://api.telegram.org
	SMTP        SMTPConfig
}

func Sign(secret, timestamp string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(timestamp + "." + string(body)))
	return "sha256=" + hex.EncodeToString(mac.Sum(nil))
}

func (s *Sender) Send(ctx context.Context, ch store.Channel, m Message) error {
	var cfg struct {
		ChatID string `json:"chatId"`
		Server string `json:"server"`
		Topic  string `json:"topic"`
		To     string `json:"to"`
	}
	_ = json.Unmarshal(ch.Config, &cfg)
	var sec struct {
		URL           string `json:"url"`
		SigningSecret string `json:"signingSecret"`
		BotToken      string `json:"botToken"`
		WebhookURL    string `json:"webhookUrl"`
		Token         string `json:"token"`
	}
	if s.Secrets != nil {
		if err := s.Secrets.OpenJSON(ch.Secret, &sec); err != nil {
			return err
		}
	} else if ch.Secret != "" {
		// No box (the agent watchdog): the secret is plain JSON from the agent's own environment.
		if err := json.Unmarshal([]byte(ch.Secret), &sec); err != nil {
			return fmt.Errorf("channel secret: %w", err)
		}
	}
	text := plainText(m)

	switch ch.Type {
	case "webhook":
		if sec.URL == "" {
			return errors.New("webhook: url missing")
		}
		body, _ := json.Marshal(m)
		ts := strconv.FormatInt(time.Now().Unix(), 10)
		h := map[string]string{"Content-Type": "application/json", "X-Warppulse-Event": m.Event, "X-Warppulse-Timestamp": ts}
		if sec.SigningSecret != "" {
			h["X-Warppulse-Signature"] = Sign(sec.SigningSecret, ts, body)
		}
		return s.post(ctx, sec.URL, body, h)
	case "telegram":
		if sec.BotToken == "" || cfg.ChatID == "" {
			return errors.New("telegram: bot token and chat id are required")
		}
		api := strings.TrimRight(cmp.Or(s.TelegramAPI, "https://api.telegram.org"), "/")
		body, _ := json.Marshal(map[string]any{"chat_id": cfg.ChatID, "text": cut(text, 4096), "disable_web_page_preview": true})
		return s.post(ctx, api+"/bot"+sec.BotToken+"/sendMessage", body, jsonHeader)
	case "discord":
		if sec.WebhookURL == "" {
			return errors.New("discord: webhook url missing")
		}
		embed := map[string]any{"title": m.Title, "description": cut(m.Body, 4096), "color": color(m), "timestamp": m.Timestamp}
		if m.URL != "" {
			embed["url"] = m.URL
		}
		body, _ := json.Marshal(map[string]any{"username": "Warppulse", "embeds": []any{embed}})
		return s.post(ctx, sec.WebhookURL, body, jsonHeader)
	case "slack":
		if sec.WebhookURL == "" {
			return errors.New("slack: webhook url missing")
		}
		body, _ := json.Marshal(map[string]any{"text": text})
		return s.post(ctx, sec.WebhookURL, body, jsonHeader)
	case "ntfy":
		if cfg.Topic == "" {
			return errors.New("ntfy: topic missing")
		}
		h := map[string]string{"Title": m.Title, "Priority": priority(m), "Tags": tag(m)}
		if m.URL != "" {
			h["Click"] = m.URL
		}
		if sec.Token != "" {
			h["Authorization"] = "Bearer " + sec.Token
		}
		url := strings.TrimRight(cmp.Or(cfg.Server, "https://ntfy.sh"), "/") + "/" + cfg.Topic
		return s.post(ctx, url, []byte(cut(bodyWithURL(m), 4096)), h)
	case "email":
		return s.Email(ctx, splitList(cfg.To), m.Title, bodyWithURL(m), nil)
	default:
		return fmt.Errorf("unknown channel type %q", ch.Type)
	}
}

var jsonHeader = map[string]string{"Content-Type": "application/json"}

func (s *Sender) post(ctx context.Context, url string, body []byte, headers map[string]string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Warppulse/1")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	client := s.HTTP
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		snippet, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
		return fmt.Errorf("HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(snippet)))
	}
	return nil
}

var headerBreaks = strings.NewReplacer("\r", "", "\n", "")

// PublicWebhook POSTs JSON to a URL an anonymous visitor supplied (status page
// subscribers): private addresses are refused at connect time and redirects are not followed.
func (s *Sender) PublicWebhook(ctx context.Context, url string, body []byte) error {
	client := &http.Client{
		Timeout:       15 * time.Second,
		Transport:     &http.Transport{DialContext: check.PublicDialer().DialContext, DisableKeepAlives: true},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	return (&Sender{HTTP: client}).post(ctx, url, body, jsonHeader)
}

// Email sends a plain-text mail. Port 465 uses implicit TLS; other ports upgrade with STARTTLS when offered.
// Line breaks are stripped from the subject and extra headers so values cannot inject headers.
func (s *Sender) Email(ctx context.Context, to []string, subject, body string, headers map[string]string) error {
	c := s.SMTP
	if c.Host == "" || c.From == "" {
		return errors.New("email: SMTP is not configured (WARPPULSE_SMTP_HOST / WARPPULSE_SMTP_FROM)")
	}
	if len(to) == 0 {
		return errors.New("email: no recipients")
	}
	port := cmp.Or(c.Port, "587")
	addr := net.JoinHostPort(c.Host, port)
	var extra strings.Builder
	for _, k := range slices.Sorted(maps.Keys(headers)) {
		extra.WriteString(headerBreaks.Replace(k))
		extra.WriteString(": ")
		extra.WriteString(headerBreaks.Replace(headers[k]))
		extra.WriteString("\r\n")
	}
	msg := "From: " + c.From + "\r\nTo: " + strings.Join(to, ", ") + "\r\nSubject: " + headerBreaks.Replace(subject) +
		"\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nDate: " +
		time.Now().Format(time.RFC1123Z) + "\r\n" + extra.String() + "\r\n" + strings.ReplaceAll(body, "\n", "\r\n")

	dialer := &net.Dialer{Timeout: 15 * time.Second}
	var conn net.Conn
	var err error
	if port == "465" {
		conn, err = (&tls.Dialer{NetDialer: dialer, Config: &tls.Config{ServerName: c.Host}}).DialContext(ctx, "tcp", addr)
	} else {
		conn, err = dialer.DialContext(ctx, "tcp", addr)
	}
	if err != nil {
		return err
	}
	// net/smtp has no context support; without a deadline a silent server hangs delivery forever.
	deadline, ok := ctx.Deadline()
	if !ok {
		deadline = time.Now().Add(time.Minute)
	}
	_ = conn.SetDeadline(deadline)
	client, err := smtp.NewClient(conn, c.Host)
	if err != nil {
		conn.Close()
		return err
	}
	defer client.Close()
	if ok, _ := client.Extension("STARTTLS"); ok && port != "465" {
		if err := client.StartTLS(&tls.Config{ServerName: c.Host}); err != nil {
			return err
		}
	}
	if c.Username != "" {
		if err := client.Auth(smtp.PlainAuth("", c.Username, c.Password, c.Host)); err != nil {
			return err
		}
	}
	if err := client.Mail(c.From); err != nil {
		return err
	}
	for _, rcpt := range to {
		if err := client.Rcpt(rcpt); err != nil {
			return err
		}
	}
	w, err := client.Data()
	if err != nil {
		return err
	}
	if _, err := io.WriteString(w, msg); err != nil {
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	return client.Quit()
}

// cut keeps s within a receiver's size limit (Telegram, Discord and ntfy reject or
// reroute longer text). Bytes bound runes and UTF-16 units, so one byte limit fits all.
func cut(s string, maxBytes int) string {
	if len(s) <= maxBytes {
		return s
	}
	return strings.ToValidUTF8(s[:maxBytes-len("…")], "") + "…"
}

func splitList(s string) []string {
	var out []string
	for p := range strings.SplitSeq(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func icon(m Message) string {
	switch m.Event {
	case "incident.resolved":
		return "✅"
	case "test":
		return "🔔"
	case "latency.anomaly":
		return "🟡"
	default:
		return "🔴"
	}
}

func bodyWithURL(m Message) string {
	if m.URL == "" {
		return m.Body
	}
	return m.Body + "\n" + m.URL
}

func plainText(m Message) string { return icon(m) + " " + m.Title + "\n" + bodyWithURL(m) }

func color(m Message) int {
	if m.Event == "incident.resolved" {
		return 0x22c55e
	}
	if m.Event == "test" {
		return 0x3b82f6
	}
	return 0xef4444
}

func priority(m Message) string {
	if m.Event == "incident.opened" || m.Event == "incident.reminder" {
		return "5"
	}
	return "3"
}

func tag(m Message) string {
	if t, ok := map[string]string{"incident.resolved": "white_check_mark", "test": "bell"}[m.Event]; ok {
		return t
	}
	return "rotating_light"
}
