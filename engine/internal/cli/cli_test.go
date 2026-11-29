package cli

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/BioHazard786/warppulse/engine/internal/config"
)

type recorded struct{ method, path, auth, body string }

func server(t *testing.T, calls *[]recorded) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		*calls = append(*calls, recorded{r.Method, r.URL.Path, r.Header.Get("Authorization"), string(b)})
		switch r.URL.Path {
		case "/api/v1/config":
			w.Write([]byte("version: 1\nmonitors: []\n"))
		case "/api/v1/config/plan", "/api/v1/config/apply":
			w.Write([]byte(`{"create":["API"],"update":["Web"],"delete":["Old"],"unchanged":["DB"]}`))
		default:
			w.WriteHeader(http.StatusBadRequest)
			w.Write([]byte(`{"error":"API: config.url bad"}`))
		}
	}))
	t.Cleanup(srv.Close)
	return srv
}

func writeFile(t *testing.T, body string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "warppulse.yaml")
	if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func run(t *testing.T, srv *httptest.Server, stdin string, args ...string) (string, error) {
	t.Helper()
	var out bytes.Buffer
	env := map[string]string{"WARPPULSE_URL": srv.URL + "/", "WARPPULSE_API_KEY": "wpk_test", "TOKEN": "s3cret"}
	err := Run(args, Env(func(k string) string { return env[k] }), strings.NewReader(stdin), &out)
	return out.String(), err
}

func TestApplyShowsPlanAsksThenApplies(t *testing.T) {
	var calls []recorded
	srv := server(t, &calls)
	file := writeFile(t, "version: 1\nmonitors:\n  - secretHeaders: { Authorization: \"Bearer ${TOKEN}\" }\n    price: $5\n")

	out, err := run(t, srv, "yes\n", "apply", "-f", file)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"+ API", "~ Web", "- Old", "1 to create, 1 to update, 1 to delete"} {
		if !strings.Contains(out, want) {
			t.Fatalf("output lacks %q:\n%s", want, out)
		}
	}
	if len(calls) != 2 || calls[0].path != "/api/v1/config/plan" || calls[1].path != "/api/v1/config/apply" {
		t.Fatalf("calls %+v", calls)
	}
	if calls[1].auth != "Bearer wpk_test" || !strings.Contains(calls[1].body, "Bearer s3cret") || !strings.Contains(calls[1].body, "price: $5") {
		t.Fatalf("bad request %+v", calls[1])
	}
}

func TestApplyStopsWithoutYes(t *testing.T) {
	var calls []recorded
	srv := server(t, &calls)
	_, err := run(t, srv, "no\n", "apply", "-f", writeFile(t, "version: 1\n"))
	if err == nil || len(calls) != 1 {
		t.Fatalf("err %v calls %d", err, len(calls))
	}
	calls = nil
	if _, err := run(t, srv, "", "apply", "--yes", "-f", writeFile(t, "version: 1\n")); err != nil || len(calls) != 2 {
		t.Fatalf("--yes: err %v calls %d", err, len(calls))
	}
}

func TestVersionNeedsNoServer(t *testing.T) {
	for _, arg := range []string{"version", "-v", "--version"} {
		var out bytes.Buffer
		err := Run([]string{arg}, func(string) string { return "" }, strings.NewReader(""), &out)
		if err != nil || out.String() != "warppulse "+config.Version+"\n" {
			t.Fatalf("%s: %q %v", arg, out.String(), err)
		}
	}
}

func TestHelpAndCompletionNeedNoServer(t *testing.T) {
	for want, args := range map[string][]string{
		"WARPPULSE_API_KEY": {"--help"},
		"--file":            {"plan", "--help"},
		"--yes":             {"apply", "-h"},
		"__start_warppulse": {"completion", "bash"},
	} {
		var out bytes.Buffer
		err := Run(args, func(string) string { return "" }, strings.NewReader(""), &out)
		if err != nil || !strings.Contains(out.String(), want) {
			t.Fatalf("%v lacks %q: %v\n%s", args, want, err, out.String())
		}
	}
}

func TestExportAndErrors(t *testing.T) {
	var calls []recorded
	srv := server(t, &calls)
	out, err := run(t, srv, "", "export")
	if err != nil || out != "version: 1\nmonitors: []\n" || calls[0].method != http.MethodGet {
		t.Fatalf("export %q %v", out, err)
	}
	if _, err := run(t, srv, "", "plan", "-f", writeFile(t, "token: ${MISSING}\n")); err == nil || !strings.Contains(err.Error(), "MISSING") {
		t.Fatalf("missing env var: %v", err)
	}
	for _, args := range [][]string{{"frobnicate"}, {"plan", "-y"}, {"apply", "extra"}} {
		if _, err := run(t, srv, "", args...); err == nil {
			t.Fatalf("%v must fail", args)
		}
	}
	if err := Run([]string{"export"}, func(string) string { return "" }, strings.NewReader(""), io.Discard); err == nil || !strings.Contains(err.Error(), "WARPPULSE_URL") {
		t.Fatalf("missing settings: %v", err)
	}
}
