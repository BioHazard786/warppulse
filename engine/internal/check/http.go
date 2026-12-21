package check

import (
	"cmp"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/BioHazard786/warppulse/engine/internal/store"
)

type httpConfig struct {
	URL             string            `json:"url"`
	Method          string            `json:"method"`
	Headers         map[string]string `json:"headers"`
	Body            string            `json:"body"`
	AcceptStatus    string            `json:"acceptStatus"` // e.g. "200-299,404"; default 200-299
	Keyword         string            `json:"keyword"`
	KeywordInvert   bool              `json:"keywordInvert"`
	JSONPath        string            `json:"jsonPath"` // dot path, e.g. data.items.0.status
	JSONExpected    string            `json:"jsonExpected"`
	MaxLatencyMs    int               `json:"maxLatencyMs"` // slower = degraded, not down
	IgnoreTLS       bool              `json:"ignoreTls"`
	FollowRedirects *bool             `json:"followRedirects"`
}

const maxBody = 1 << 20

func (c *Checker) http(ctx context.Context, m store.Monitor) Result {
	cfg, err := decode[httpConfig](m.Config)
	if err != nil || cfg.URL == "" {
		return fail("invalid http config: url is required")
	}
	var secret struct {
		Headers map[string]string `json:"headers"`
	}
	if m.Secret != "" && c.Secrets != nil {
		if err := c.Secrets.OpenJSON(m.Secret, &secret); err != nil {
			return fail("%v", err)
		}
	}
	method := cmp.Or(strings.ToUpper(cfg.Method), http.MethodGet)
	req, err := http.NewRequestWithContext(ctx, method, cfg.URL, strings.NewReader(cfg.Body))
	if err != nil {
		return fail("%v", err)
	}
	req.Header.Set("User-Agent", "Warppulse/1 (+uptime monitor)")
	for k, v := range cfg.Headers {
		req.Header.Set(k, v)
	}
	for k, v := range secret.Headers {
		req.Header.Set(k, v)
	}

	client := &http.Client{
		Transport: &http.Transport{
			DialContext:       c.dialer().DialContext,
			TLSClientConfig:   &tls.Config{InsecureSkipVerify: cfg.IgnoreTLS, RootCAs: c.RootCAs}, //nolint:gosec // user opt-in
			DisableKeepAlives: true,
			Proxy:             http.ProxyFromEnvironment,
		},
		CheckRedirect: func(_ *http.Request, via []*http.Request) error {
			if cfg.FollowRedirects != nil && !*cfg.FollowRedirects {
				return http.ErrUseLastResponse
			}
			if len(via) >= 10 {
				return errors.New("too many redirects")
			}
			return nil
		},
	}
	start := time.Now()
	resp, err := client.Do(req)
	if err != nil {
		return fail("%v", err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, maxBody))
	latency := int(time.Since(start).Milliseconds())

	r := Result{LatencyMs: latency, Message: fmt.Sprintf("HTTP %d", resp.StatusCode)}
	if !statusAccepted(resp.StatusCode, cfg.AcceptStatus) {
		r.Message += failDetail(resp, body)
		return r
	}
	if cfg.Keyword != "" {
		found := strings.Contains(string(body), cfg.Keyword)
		if found == cfg.KeywordInvert {
			verb := map[bool]string{true: "found", false: "not found"}[found]
			r.Message = fmt.Sprintf("HTTP %d, keyword %q %s", resp.StatusCode, cfg.Keyword, verb) + failDetail(resp, body)
			return r
		}
	}
	if cfg.JSONPath != "" {
		var doc any
		if err := json.Unmarshal(body, &doc); err != nil {
			r.Message = fmt.Sprintf("HTTP %d, body is not JSON", resp.StatusCode) + failDetail(resp, body)
			return r
		}
		if got := lookup(doc, cfg.JSONPath); got != cfg.JSONExpected {
			r.Message = fmt.Sprintf("HTTP %d, %s = %q, want %q", resp.StatusCode, cfg.JSONPath, got, cfg.JSONExpected) + failDetail(resp, body)
			return r
		}
	}
	r.OK = true
	if cfg.MaxLatencyMs > 0 && latency > cfg.MaxLatencyMs {
		r.Degraded = true
		r.Message = fmt.Sprintf("HTTP %d, slower than %dms (%dms)", resp.StatusCode, cfg.MaxLatencyMs, latency)
	}
	return r
}

// Platform request ids, so a failed check can be found in the host's function logs.
var requestIDHeaders = []string{"X-Nf-Request-Id", "X-Vercel-Id", "Cf-Ray", "X-Request-Id"}

var titleRe = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)

const maxExcerpt = 200

// failDetail is appended to a failure message: the request id and a short excerpt of the body.
func failDetail(resp *http.Response, body []byte) string {
	var parts []string
	for _, h := range requestIDHeaders {
		if v := resp.Header.Get(h); v != "" {
			parts = append(parts, strings.ToLower(h)+" "+v)
			break
		}
	}
	text := string(body)
	trimmed := strings.TrimSpace(text)
	if strings.Contains(resp.Header.Get("Content-Type"), "html") || strings.HasPrefix(trimmed, "<") {
		text = "" // markup is noise; keep only the page title
		if m := titleRe.FindStringSubmatch(trimmed); m != nil {
			text = m[1]
		}
	}
	if excerpt := strings.Join(strings.Fields(text), " "); excerpt != "" {
		if len(excerpt) > maxExcerpt {
			n := maxExcerpt
			for n > 0 && !utf8.RuneStart(excerpt[n]) {
				n--
			}
			excerpt = excerpt[:n] + "…"
		}
		parts = append(parts, strconv.Quote(excerpt))
	}
	if len(parts) == 0 {
		return ""
	}
	return " (" + strings.Join(parts, ", ") + ")"
}

func statusAccepted(code int, spec string) bool {
	if strings.TrimSpace(spec) == "" {
		spec = "200-299"
	}
	for part := range strings.SplitSeq(spec, ",") {
		lo, hi, isRange := strings.Cut(strings.TrimSpace(part), "-")
		from, err1 := strconv.Atoi(lo)
		to := from
		var err2 error
		if isRange {
			to, err2 = strconv.Atoi(hi)
		}
		if err1 == nil && err2 == nil && code >= from && code <= to {
			return true
		}
	}
	return false
}

// lookup walks a dot path ("a.b.0.c") through decoded JSON and renders the leaf.
func lookup(doc any, path string) string {
	cur := doc
	for key := range strings.SplitSeq(path, ".") {
		switch node := cur.(type) {
		case map[string]any:
			v, ok := node[key]
			if !ok {
				return "<missing>"
			}
			cur = v
		case []any:
			i, err := strconv.Atoi(key)
			if err != nil || i < 0 || i >= len(node) {
				return "<missing>"
			}
			cur = node[i]
		default:
			return "<missing>"
		}
	}
	if s, ok := cur.(string); ok {
		return s
	}
	raw, _ := json.Marshal(cur)
	return string(raw)
}
