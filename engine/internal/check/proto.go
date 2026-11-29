package check

import (
	"bufio"
	"bytes"
	"cmp"
	"context"
	"crypto/tls"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/smtp"
	"strings"
	"time"

	"github.com/coder/websocket"

	"github.com/BioHazard786/warppulse/engine/internal/store"
)

// Protocol checks prove a server answers its own protocol, without credentials.

type hostPort struct {
	Host    string `json:"host"`
	Port    int    `json:"port"`
	TLS     string `json:"tls"`     // smtp/imap: "none", "starttls" or "tls"
	Service string `json:"service"` // grpc health service name ("" = whole server)
}

func (c *Checker) connect(ctx context.Context, m store.Monitor) (net.Conn, hostPort, error) {
	cfg, err := decode[hostPort](m.Config)
	if err != nil || cfg.Host == "" || cfg.Port == 0 {
		return nil, cfg, fmt.Errorf("invalid %s config: host and port are required", m.Type)
	}
	addr := net.JoinHostPort(cfg.Host, fmt.Sprint(cfg.Port))
	conn, err := c.dialer().DialContext(ctx, "tcp", addr)
	if err != nil {
		return nil, cfg, err
	}
	if cfg.TLS == "tls" {
		conn = tls.Client(conn, &tls.Config{ServerName: cfg.Host, RootCAs: c.RootCAs})
	}
	if d, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(d)
	}
	return conn, cfg, nil
}

func (c *Checker) protocol(ctx context.Context, m store.Monitor, talk func(net.Conn, hostPort) (string, error)) Result {
	start := time.Now()
	conn, cfg, err := c.connect(ctx, m)
	if err != nil {
		return fail("%v", err)
	}
	defer conn.Close()
	msg, err := talk(conn, cfg)
	if err != nil {
		return fail("%v", err)
	}
	return Result{OK: true, LatencyMs: int(time.Since(start).Milliseconds()), Message: msg}
}

func (c *Checker) smtp(ctx context.Context, m store.Monitor) Result {
	return c.protocol(ctx, m, func(conn net.Conn, cfg hostPort) (string, error) {
		client, err := smtp.NewClient(conn, cfg.Host)
		if err != nil {
			return "", fmt.Errorf("no SMTP greeting: %w", err)
		}
		defer client.Close()
		if err := client.Hello("warppulse.local"); err != nil {
			return "", err
		}
		if cfg.TLS == "starttls" {
			if err := client.StartTLS(&tls.Config{ServerName: cfg.Host, RootCAs: c.RootCAs}); err != nil {
				return "", fmt.Errorf("STARTTLS: %w", err)
			}
		}
		_ = client.Quit()
		return "220 SMTP server ready", nil
	})
}

func (c *Checker) imap(ctx context.Context, m store.Monitor) Result {
	return c.protocol(ctx, m, func(conn net.Conn, cfg hostPort) (string, error) {
		r := bufio.NewReader(conn)
		greeting, err := r.ReadString('\n')
		if err != nil || !strings.HasPrefix(greeting, "* OK") {
			return "", fmt.Errorf("no IMAP greeting (got %q)", strings.TrimSpace(greeting))
		}
		if cfg.TLS == "starttls" {
			fmt.Fprint(conn, "a1 STARTTLS\r\n")
			line, err := r.ReadString('\n')
			if err != nil || !strings.HasPrefix(line, "a1 OK") {
				return "", fmt.Errorf("STARTTLS refused: %q", strings.TrimSpace(line))
			}
			tc := tls.Client(conn, &tls.Config{ServerName: cfg.Host, RootCAs: c.RootCAs})
			if err := tc.Handshake(); err != nil {
				return "", fmt.Errorf("STARTTLS: %w", err)
			}
		}
		return "IMAP " + strings.TrimSpace(greeting), nil
	})
}

// postgres sends an SSLRequest; any Postgres answers a single 'S' or 'N'.
func (c *Checker) postgres(ctx context.Context, m store.Monitor) Result {
	return c.protocol(ctx, m, func(conn net.Conn, _ hostPort) (string, error) {
		req := make([]byte, 8)
		binary.BigEndian.PutUint32(req[0:], 8)
		binary.BigEndian.PutUint32(req[4:], 80877103)
		if _, err := conn.Write(req); err != nil {
			return "", err
		}
		b := make([]byte, 1)
		if _, err := io.ReadFull(conn, b); err != nil || (b[0] != 'S' && b[0] != 'N') {
			return "", fmt.Errorf("not a postgres server")
		}
		return map[byte]string{'S': "postgres accepting connections (TLS available)", 'N': "postgres accepting connections"}[b[0]], nil
	})
}

// mysql reads the server's initial handshake packet.
func (c *Checker) mysql(ctx context.Context, m store.Monitor) Result {
	return c.protocol(ctx, m, func(conn net.Conn, _ hostPort) (string, error) {
		hdr := make([]byte, 4)
		if _, err := io.ReadFull(conn, hdr); err != nil {
			return "", fmt.Errorf("no MySQL handshake: %w", err)
		}
		n := int(hdr[0]) | int(hdr[1])<<8 | int(hdr[2])<<16
		payload := make([]byte, min(n, 1024))
		if _, err := io.ReadFull(conn, payload); err != nil || len(payload) < 2 {
			return "", fmt.Errorf("no MySQL handshake")
		}
		switch payload[0] {
		case 10:
			version, _, _ := bytes.Cut(payload[1:], []byte{0})
			return "mysql " + string(version), nil
		case 0xff:
			// An error packet (e.g. "Host is not allowed") still proves the server is up.
			return "mysql answering: " + string(payload[min(9, len(payload)):]), nil
		default:
			return "", fmt.Errorf("not a mysql server")
		}
	})
}

func (c *Checker) redis(ctx context.Context, m store.Monitor) Result {
	return c.protocol(ctx, m, func(conn net.Conn, _ hostPort) (string, error) {
		if _, err := fmt.Fprint(conn, "PING\r\n"); err != nil {
			return "", err
		}
		line, _ := bufio.NewReader(conn).ReadString('\n')
		line = strings.TrimSpace(line)
		switch {
		case line == "+PONG":
			return "PONG", nil
		case strings.HasPrefix(line, "-NOAUTH"):
			return "redis answering (auth required)", nil
		default:
			return "", fmt.Errorf("not a redis server (got %q)", line)
		}
	})
}

func (c *Checker) websocket(ctx context.Context, m store.Monitor) Result {
	cfg, err := decode[struct {
		URL string `json:"url"`
	}](m.Config)
	if err != nil || !(strings.HasPrefix(cfg.URL, "ws://") || strings.HasPrefix(cfg.URL, "wss://")) {
		return fail("invalid websocket config: url must start with ws:// or wss://")
	}
	client := &http.Client{Transport: &http.Transport{
		DialContext:       c.dialer().DialContext,
		TLSClientConfig:   &tls.Config{RootCAs: c.RootCAs},
		DisableKeepAlives: true, // a refused upgrade must not leave an idle connection behind
	}}
	start := time.Now()
	ws, _, err := websocket.Dial(ctx, cfg.URL, &websocket.DialOptions{HTTPClient: client})
	if err != nil {
		return fail("%v", err)
	}
	ws.CloseNow()
	return Result{OK: true, LatencyMs: int(time.Since(start).Milliseconds()), Message: "websocket handshake OK"}
}

// grpc calls grpc.health.v1.Health/Check with a hand-encoded protobuf request.
func (c *Checker) grpc(ctx context.Context, m store.Monitor) Result {
	cfg, err := decode[struct {
		Host    string `json:"host"`
		Port    int    `json:"port"`
		Service string `json:"service"`
		TLS     *bool  `json:"tls"`
	}](m.Config)
	if err != nil || cfg.Host == "" || cfg.Port == 0 {
		return fail("invalid grpc config: host and port are required")
	}
	useTLS := cfg.TLS == nil || *cfg.TLS
	var protocols http.Protocols // stdlib HTTP/2: h2 over TLS, or h2c with prior knowledge
	protocols.SetHTTP2(useTLS)
	protocols.SetUnencryptedHTTP2(!useTLS)
	tr := &http.Transport{
		DialContext:       c.dialer().DialContext,
		TLSClientConfig:   &tls.Config{RootCAs: c.RootCAs},
		Protocols:         &protocols,
		DisableKeepAlives: true, // a Transport per check must not keep its connection and goroutines
	}
	scheme := map[bool]string{true: "https", false: "http"}[useTLS]
	// HealthCheckRequest{service}: field 1, wire type 2 (tag 0x0a), varint length, bytes.
	var msg []byte
	if cfg.Service != "" {
		msg = append(binary.AppendUvarint([]byte{0x0a}, uint64(len(cfg.Service))), cfg.Service...)
	}
	// gRPC frame: not-compressed flag, then the 4-byte big-endian message length.
	body := append(binary.BigEndian.AppendUint32([]byte{0}, uint32(len(msg))), msg...)
	url := fmt.Sprintf("%s://%s/grpc.health.v1.Health/Check", scheme, net.JoinHostPort(cfg.Host, fmt.Sprint(cfg.Port)))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return fail("%v", err)
	}
	req.Header.Set("Content-Type", "application/grpc")
	req.Header.Set("TE", "trailers")
	start := time.Now()
	resp, err := (&http.Client{Transport: tr}).Do(req)
	if err != nil {
		return fail("%v", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
	status := resp.Trailer.Get("Grpc-Status")
	if status == "" {
		status = resp.Header.Get("Grpc-Status")
	}
	if status != "0" {
		return fail("grpc status %s %s", cmp.Or(status, "missing"), resp.Trailer.Get("Grpc-Message"))
	}
	// HealthCheckResponse{status = 1}: 5-byte frame header, then field 1 varint.
	serving := len(raw) >= 7 && raw[5] == 0x08 && raw[6] == 0x01
	names := map[bool]string{true: "SERVING", false: "NOT_SERVING"}
	r := Result{OK: serving, LatencyMs: int(time.Since(start).Milliseconds()), Message: "health " + names[serving]}
	return r
}
