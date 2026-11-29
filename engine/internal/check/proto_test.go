package check

import (
	"bufio"
	"encoding/binary"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/coder/websocket"
)

// serve accepts one connection at a time and hands it to fn.
func serve(t *testing.T, fn func(net.Conn)) (string, int) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			go func() { defer c.Close(); fn(c) }()
		}
	}()
	addr := ln.Addr().(*net.TCPAddr)
	return "127.0.0.1", addr.Port
}

// longService needs a two-byte protobuf length.
var longService = "grpc.health.v1." + strings.Repeat("x", 200)

func TestProtocolChecks(t *testing.T) {
	c := &Checker{}
	smtpHost, smtpPort := serve(t, func(c net.Conn) {
		c.Write([]byte("220 mail.example ESMTP\r\n"))
		r := bufio.NewReader(c)
		for {
			line, err := r.ReadString('\n')
			if err != nil {
				return
			}
			switch {
			case strings.HasPrefix(line, "EHLO"):
				c.Write([]byte("250-mail.example\r\n250 OK\r\n"))
			case strings.HasPrefix(line, "QUIT"):
				c.Write([]byte("221 bye\r\n"))
				return
			default:
				c.Write([]byte("250 OK\r\n"))
			}
		}
	})
	imapHost, imapPort := serve(t, func(c net.Conn) { c.Write([]byte("* OK [CAPABILITY IMAP4rev1] ready\r\n")) })
	pgHost, pgPort := serve(t, func(c net.Conn) {
		buf := make([]byte, 8)
		if _, err := c.Read(buf); err == nil && binary.BigEndian.Uint32(buf[4:]) == 80877103 {
			c.Write([]byte("N"))
		}
	})
	myHost, myPort := serve(t, func(c net.Conn) {
		payload := append([]byte{10}, []byte("8.4.0\x00")...)
		hdr := []byte{byte(len(payload)), 0, 0, 0}
		c.Write(append(hdr, payload...))
	})
	redisHost, redisPort := serve(t, func(c net.Conn) {
		bufio.NewReader(c).ReadString('\n')
		c.Write([]byte("+PONG\r\n"))
	})
	junkHost, junkPort := serve(t, func(c net.Conn) { c.Write([]byte("HTTP/1.1 400 Bad Request\r\n\r\n")) })

	ws := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if c, err := websocket.Accept(w, r, nil); err == nil {
			c.CloseNow()
		}
	}))
	defer ws.Close()

	grpc := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/grpc.health.v1.Health/Check" || r.Header.Get("Content-Type") != "application/grpc" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		// Decode the HealthCheckRequest frame: flag, 4-byte length, then field 1 (service) as tag, varint length, bytes.
		raw, _ := io.ReadAll(r.Body)
		service, valid := "", len(raw) >= 5 && int(binary.BigEndian.Uint32(raw[1:5])) == len(raw)-5
		if valid && len(raw) > 5 {
			n, k := binary.Uvarint(raw[6:])
			valid = raw[5] == 0x0a && k > 0 && 6+k+int(n) == len(raw)
			if valid {
				service = string(raw[6+k:])
			}
		}
		status := byte(1) // SERVING
		if !valid || (service != "" && service != longService) {
			status = 2
		}
		w.Header().Set("Content-Type", "application/grpc")
		w.Header().Set("Trailer", "Grpc-Status")
		w.Write([]byte{0, 0, 0, 0, 2, 0x08, status})
		w.Header().Set("Grpc-Status", "0")
	}))
	grpc.Config.Protocols = new(http.Protocols)
	grpc.Config.Protocols.SetUnencryptedHTTP2(true)
	grpc.Start()
	defer grpc.Close()
	_, grpcPortText, _ := net.SplitHostPort(strings.TrimPrefix(grpc.URL, "http://"))
	grpcPort, _ := strconv.Atoi(grpcPortText)

	hp := func(h string, p int) map[string]any { return map[string]any{"host": h, "port": p} }
	tests := []struct {
		typ  string
		cfg  map[string]any
		ok   bool
		want string
	}{
		{"smtp", map[string]any{"host": smtpHost, "port": smtpPort, "tls": "none"}, true, "220"},
		{"imap", map[string]any{"host": imapHost, "port": imapPort, "tls": "none"}, true, "IMAP"},
		{"postgres", hp(pgHost, pgPort), true, "postgres"},
		{"mysql", hp(myHost, myPort), true, "8.4.0"},
		{"redis", hp(redisHost, redisPort), true, "PONG"},
		{"redis", hp(junkHost, junkPort), false, "not a redis"},
		{"postgres", hp(junkHost, junkPort), false, "not a postgres"},
		{"smtp", map[string]any{"host": junkHost, "port": junkPort, "tls": "none"}, false, ""},
		{"websocket", map[string]any{"url": "ws" + strings.TrimPrefix(ws.URL, "http")}, true, "handshake"},
		{"grpc", map[string]any{"host": "127.0.0.1", "port": grpcPort, "tls": false}, true, "SERVING"},
		{"grpc", map[string]any{"host": "127.0.0.1", "port": grpcPort, "tls": false, "service": longService}, true, "SERVING"},
	}
	for _, tt := range tests {
		t.Run(tt.typ, func(t *testing.T) {
			r := run(t, c, mon(tt.typ, tt.cfg))
			if r.OK != tt.ok || !strings.Contains(r.Message, tt.want) {
				t.Fatalf("got %+v", r)
			}
		})
	}
}
