package check

import (
	"cmp"
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"math"
	"net"
	"net/http"
	"net/netip"
	"os"
	"slices"
	"strings"
	"time"

	"golang.org/x/net/icmp"
	"golang.org/x/net/ipv4"
	"golang.org/x/net/ipv6"

	"github.com/BioHazard786/warppulse/engine/internal/store"
)

func (c *Checker) dns(ctx context.Context, m store.Monitor) Result {
	cfg, err := decode[struct {
		Host       string `json:"host"`
		RecordType string `json:"recordType"`
		Expected   string `json:"expected"`
		Resolver   string `json:"resolver"` // optional "ip:port"
	}](m.Config)
	if err != nil || cfg.Host == "" {
		return fail("invalid dns config: host is required")
	}
	res := &net.Resolver{}
	if cfg.Resolver != "" {
		res = &net.Resolver{PreferGo: true, Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
			return c.dialer().DialContext(ctx, network, cfg.Resolver)
		}}
	}
	typ := strings.ToUpper(cmp.Or(cfg.RecordType, "A"))
	var records []string
	switch typ {
	case "A", "AAAA":
		network := map[string]string{"A": "ip4", "AAAA": "ip6"}[typ]
		ips, e := res.LookupIP(ctx, network, cfg.Host)
		for _, ip := range ips {
			records = append(records, ip.String())
		}
		err = e
	case "CNAME":
		var cname string
		cname, err = res.LookupCNAME(ctx, cfg.Host)
		records = []string{cname}
	case "MX":
		mxs, e := res.LookupMX(ctx, cfg.Host)
		for _, mx := range mxs {
			records = append(records, mx.Host)
		}
		err = e
	case "TXT":
		records, err = res.LookupTXT(ctx, cfg.Host)
	case "NS":
		nss, e := res.LookupNS(ctx, cfg.Host)
		for _, ns := range nss {
			records = append(records, ns.Host)
		}
		err = e
	default:
		return fail("unsupported record type %q", typ)
	}
	if err != nil {
		return fail("%v", err)
	}
	for i, r := range records {
		records[i] = strings.TrimSuffix(r, ".")
	}
	summary := fmt.Sprintf("%s: %s", typ, strings.Join(records, ", "))
	want := strings.TrimSuffix(cfg.Expected, ".")
	if want != "" && !slices.Contains(records, want) {
		return fail("%s (expected %s)", summary, want)
	}
	if len(records) == 0 {
		return fail("%s: no records", typ)
	}
	return Result{OK: true, Message: summary}
}

func (c *Checker) tls(ctx context.Context, m store.Monitor) Result {
	cfg, err := decode[struct {
		Host     string `json:"host"`
		Port     int    `json:"port"`
		WarnDays int    `json:"warnDays"`
	}](m.Config)
	if err != nil || cfg.Host == "" {
		return fail("invalid tls config: host is required")
	}
	if cfg.Port == 0 {
		cfg.Port = 443
	}
	if cfg.WarnDays == 0 {
		cfg.WarnDays = 14
	}
	d := &tls.Dialer{NetDialer: c.dialer(), Config: &tls.Config{ServerName: cfg.Host, RootCAs: c.RootCAs}}
	conn, err := d.DialContext(ctx, "tcp", net.JoinHostPort(cfg.Host, fmt.Sprint(cfg.Port)))
	if err != nil {
		return fail("%v", err)
	}
	defer conn.Close()
	leaf := conn.(*tls.Conn).ConnectionState().PeerCertificates[0]
	return expiryResult("certificate", leaf.NotAfter, c.now(), cfg.WarnDays)
}

func expiryResult(what string, expiry, now time.Time, warnDays int) Result {
	days := int(math.Floor(expiry.Sub(now).Hours() / 24))
	if days < 0 {
		return fail("%s expired on %s", what, expiry.Format(time.DateOnly))
	}
	msg := fmt.Sprintf("%s expires in %d days (%s)", what, days, expiry.Format(time.DateOnly))
	return Result{OK: days >= warnDays, Message: msg}
}

func (c *Checker) domain(ctx context.Context, m store.Monitor) Result {
	cfg, err := decode[struct {
		Domain   string `json:"domain"`
		WarnDays int    `json:"warnDays"`
	}](m.Config)
	if err != nil || cfg.Domain == "" {
		return fail("invalid domain config: domain is required")
	}
	if cfg.WarnDays == 0 {
		cfg.WarnDays = 30
	}
	url := strings.TrimRight(cmp.Or(c.RDAPBase, "https://rdap.org"), "/") + "/domain/" + cfg.Domain
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	req.Header.Set("Accept", "application/rdap+json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fail("%v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fail("RDAP lookup returned HTTP %d", resp.StatusCode)
	}
	var doc struct {
		Events []struct {
			Action string    `json:"eventAction"`
			Date   time.Time `json:"eventDate"`
		} `json:"events"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&doc); err != nil {
		return fail("invalid RDAP response: %v", err)
	}
	for _, e := range doc.Events {
		if e.Action == "expiration" {
			return expiryResult("domain", e.Date, c.now(), cfg.WarnDays)
		}
	}
	return fail("registry did not publish an expiration date")
}

// ping sends one unprivileged ICMP echo (UDP ping socket), so it works without CAP_NET_RAW
// as long as net.ipv4.ping_group_range includes the process's group.
func (c *Checker) ping(ctx context.Context, m store.Monitor) Result {
	cfg, err := decode[struct {
		Host string `json:"host"`
	}](m.Config)
	if err != nil || cfg.Host == "" {
		return fail("invalid ping config: host is required")
	}
	addrs, err := net.DefaultResolver.LookupNetIP(ctx, "ip", cfg.Host)
	if err != nil || len(addrs) == 0 {
		return fail("cannot resolve %s: %v", cfg.Host, err)
	}
	ip := addrs[0].Unmap()
	if c.BlockPrivate && isPrivate(ip) {
		return fail("%v", errPrivate)
	}
	network, listen, proto := "udp4", "0.0.0.0", 1
	var echo, reply icmp.Type = ipv4.ICMPTypeEcho, ipv4.ICMPTypeEchoReply
	if ip.Is6() {
		network, listen, proto = "udp6", "::", 58
		echo, reply = ipv6.ICMPTypeEchoRequest, ipv6.ICMPTypeEchoReply
	}
	conn, err := icmp.ListenPacket(network, listen)
	if err != nil {
		return fail("ping socket: %v", err)
	}
	defer conn.Close()
	if dl, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(dl)
	}
	msg, _ := (&icmp.Message{Type: echo, Body: &icmp.Echo{ID: os.Getpid() & 0xffff, Seq: 1, Data: []byte("warppulse")}}).Marshal(nil)
	start := time.Now()
	if _, err := conn.WriteTo(msg, &net.UDPAddr{IP: ip.AsSlice()}); err != nil {
		return fail("%v", err)
	}
	buf := make([]byte, 1500)
	for {
		n, peer, err := conn.ReadFrom(buf)
		if err != nil {
			return fail("no reply from %s: %v", ip, err)
		}
		parsed, err := icmp.ParseMessage(proto, buf[:n])
		if err != nil || parsed.Type != reply {
			continue
		}
		if p, ok := peer.(*net.UDPAddr); ok {
			if a, _ := netip.AddrFromSlice(p.IP); a.Unmap() != ip {
				continue
			}
		}
		ms := int(time.Since(start).Milliseconds())
		return Result{OK: true, LatencyMs: max(ms, 1), Message: fmt.Sprintf("reply from %s in %dms", ip, ms)}
	}
}
