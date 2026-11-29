// Package check runs one probe of a monitor and reports what it saw.
package check

import (
	"context"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/netip"
	"strings"
	"syscall"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/secrets"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

// Result is also the agent wire format (protocol/PROTOCOL.md), hence the JSON tags.
type Result struct {
	OK        bool   `json:"ok"`
	Degraded  bool   `json:"degraded"` // up, but slower than the monitor's latency threshold
	LatencyMs int    `json:"latencyMs"`
	Message   string `json:"message"`
	// Each agent location's own answer, when the result combines several (engine-side only).
	Locations []LocationResult `json:"-"`
}

type LocationResult struct {
	Location  string
	OK        bool
	LatencyMs int
}

func fail(format string, args ...any) Result { return Result{Message: fmt.Sprintf(format, args...)} }

type Checker struct {
	Secrets      *secrets.Box
	BlockPrivate bool           // refuse private/loopback targets (SSRF guard for shared instances)
	RootCAs      *x509.CertPool // nil = system roots
	RDAPBase     string         // default https://rdap.org
	Now          func() time.Time
}

func (c *Checker) now() time.Time {
	if c.Now != nil {
		return c.Now()
	}
	return time.Now()
}

const defaultTimeout = 10 * time.Second

func (c *Checker) Run(ctx context.Context, m store.Monitor) Result {
	timeout := time.Duration(m.TimeoutSeconds) * time.Second
	if timeout <= 0 {
		timeout = defaultTimeout
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	start := time.Now()
	var r Result
	switch m.Type {
	case "http":
		r = c.http(ctx, m)
	case "tcp":
		r = c.tcp(ctx, m)
	case "ping":
		r = c.ping(ctx, m)
	case "dns":
		r = c.dns(ctx, m)
	case "tls":
		r = c.tls(ctx, m)
	case "domain":
		r = c.domain(ctx, m)
	case "smtp":
		r = c.smtp(ctx, m)
	case "imap":
		r = c.imap(ctx, m)
	case "postgres":
		r = c.postgres(ctx, m)
	case "mysql":
		r = c.mysql(ctx, m)
	case "redis":
		r = c.redis(ctx, m)
	case "websocket":
		r = c.websocket(ctx, m)
	case "grpc":
		r = c.grpc(ctx, m)
	case "push":
		r = fail("push monitors wait for heartbeats and cannot be checked actively")
	default:
		r = fail("unknown monitor type %q", m.Type)
	}
	if r.LatencyMs == 0 {
		r.LatencyMs = int(time.Since(start).Milliseconds())
	}
	if !r.OK && errors.Is(ctx.Err(), context.DeadlineExceeded) && !strings.Contains(r.Message, "timeout") {
		r.Message = fmt.Sprintf("timeout after %s: %s", timeout, r.Message)
	}
	return r
}

func decode[T any](raw json.RawMessage) (T, error) {
	var v T
	if len(raw) == 0 {
		return v, nil
	}
	err := json.Unmarshal(raw, &v)
	return v, err
}

var (
	cgnat       = netip.MustParsePrefix("100.64.0.0/10")
	thisNetwork = netip.MustParsePrefix("0.0.0.0/8") // Linux routes 0.x.x.x to the local host
	nat64       = netip.MustParsePrefix("64:ff9b::/96")
	nat64Local  = netip.MustParsePrefix("64:ff9b:1::/48") // RFC 8215: site-local translators
	sixToFour   = netip.MustParsePrefix("2002::/16")
)

func isPrivate(ip netip.Addr) bool {
	ip = ip.Unmap()
	// NAT64 and 6to4 addresses reach the IPv4 address embedded in them.
	switch b := ip.As16(); {
	case nat64.Contains(ip):
		return isPrivate(netip.AddrFrom4([4]byte(b[12:16])))
	case sixToFour.Contains(ip):
		return isPrivate(netip.AddrFrom4([4]byte(b[2:6])))
	}
	return ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() ||
		ip.IsUnspecified() || ip.IsMulticast() || cgnat.Contains(ip) || thisNetwork.Contains(ip) || nat64Local.Contains(ip)
}

var errPrivate = errors.New("target resolves to a private address, blocked by WARPPULSE_BLOCK_PRIVATE_TARGETS")

// PublicDialer refuses private and loopback addresses, for URLs typed in by anonymous users.
func PublicDialer() *net.Dialer { return (&Checker{BlockPrivate: true}).dialer() }

// dialer checks the resolved IP at connect time, which also defeats DNS rebinding.
func (c *Checker) dialer() *net.Dialer {
	d := &net.Dialer{}
	if c.BlockPrivate {
		d.Control = func(_, address string, _ syscall.RawConn) error {
			host, _, _ := net.SplitHostPort(address)
			if ip, err := netip.ParseAddr(host); err != nil || isPrivate(ip) {
				return errPrivate
			}
			return nil
		}
	}
	return d
}

func (c *Checker) tcp(ctx context.Context, m store.Monitor) Result {
	cfg, err := decode[struct {
		Host string `json:"host"`
		Port int    `json:"port"`
	}](m.Config)
	if err != nil || cfg.Host == "" || cfg.Port == 0 {
		return fail("invalid tcp config: host and port are required")
	}
	start := time.Now()
	conn, err := c.dialer().DialContext(ctx, "tcp", net.JoinHostPort(cfg.Host, fmt.Sprint(cfg.Port)))
	if err != nil {
		return fail("%v", err)
	}
	conn.Close()
	return Result{OK: true, LatencyMs: int(time.Since(start).Milliseconds()), Message: "port open"}
}
