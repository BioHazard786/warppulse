package config

import (
	"log/slog"
	"maps"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLoadDefaults(t *testing.T) {
	c, err := Parse(map[string]string{"WARPPULSE_INTERNAL_KEY": "ik", "WARPPULSE_SECRET_KEY": "sk"})
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != "8080" || c.DBPath != "./data/warppulse.db" || c.RawRetention() != 30*24*time.Hour || c.MaxConcurrent != 64 || c.BlockPrivate {
		t.Fatalf("defaults %+v", c)
	}
}

func TestLoadOverrides(t *testing.T) {
	c, err := Parse(map[string]string{
		"WARPPULSE_INTERNAL_KEY": "ik", "WARPPULSE_SECRET_KEY": "sk", "WARPPULSE_ENGINE_PORT": "9000",
		"WARPPULSE_BLOCK_PRIVATE_TARGETS": "true", "WARPPULSE_RAW_RETENTION_DAYS": "14",
		"WARPPULSE_BASE_URL": "https://pulse.example/", "WARPPULSE_SMTP_HOST": "smtp.example",
	})
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != "9000" || !c.BlockPrivate || c.RawRetention() != 14*24*time.Hour || c.BaseURL != "https://pulse.example" || c.SMTPHost != "smtp.example" {
		t.Fatalf("overrides %+v", c)
	}
}

func TestLoadRequiresKeys(t *testing.T) {
	_, err := Parse(map[string]string{})
	if err == nil || !strings.Contains(err.Error(), "WARPPULSE_INTERNAL_KEY") || !strings.Contains(err.Error(), "WARPPULSE_SECRET_KEY") {
		t.Fatalf("got %v", err)
	}
	if _, err := Parse(map[string]string{"WARPPULSE_INTERNAL_KEY": "short", "WARPPULSE_SECRET_KEY": "sk", "WARPPULSE_RAW_RETENTION_DAYS": "0"}); err == nil {
		t.Fatal("retention of 0 days must be rejected")
	}
}

func TestLoadRejectsEmptyKeys(t *testing.T) {
	if _, err := Parse(map[string]string{"WARPPULSE_INTERNAL_KEY": "", "WARPPULSE_SECRET_KEY": ""}); err == nil {
		t.Fatal("empty keys (e.g. a blank line copied from .env.example) must be rejected")
	}
}

func TestParseRejectsBadValues(t *testing.T) {
	base := map[string]string{"WARPPULSE_INTERNAL_KEY": "ik", "WARPPULSE_SECRET_KEY": "sk"}
	for k, v := range map[string][2]string{ // value, text the error must contain
		"WARPPULSE_LOG_LEVEL":             {"loud", "LogLevel"},
		"WARPPULSE_LOG_FORMAT":            {"xml", "WARPPULSE_LOG_FORMAT"},
		"WARPPULSE_BASE_URL":              {"pulse.example", "WARPPULSE_BASE_URL"},
		"WARPPULSE_ENGINE_PORT":                  {"http", "WARPPULSE_ENGINE_PORT"},
		"WARPPULSE_MAX_CONCURRENT_CHECKS": {"0", "WARPPULSE_MAX_CONCURRENT_CHECKS"},
	} {
		env := maps.Clone(base)
		env[k] = v[0]
		if _, err := Parse(env); err == nil || !strings.Contains(err.Error(), v[1]) {
			t.Errorf("%s=%q: got %v", k, v[0], err)
		}
	}
	c, err := Parse(maps.Clone(base))
	if err != nil || c.LogLevel != slog.LevelInfo || c.LogFormat != "text" {
		t.Fatalf("%+v %v", c, err)
	}
}

func TestLoadReadsEnvFileButRealEnvWins(t *testing.T) {
	path := filepath.Join(t.TempDir(), ".env")
	if err := os.WriteFile(path, []byte("WARPPULSE_INTERNAL_KEY=from-file\nWARPPULSE_SECRET_KEY=from-file\nWARPPULSE_ENGINE_PORT=9100\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("WARPPULSE_ENGINE_PORT", "9200")
	c, err := Load(path)
	if err != nil || c.InternalKey != "from-file" || c.Port != "9200" {
		t.Fatalf("%+v %v", c, err)
	}
	if _, err := Load(filepath.Join(t.TempDir(), "missing.env")); err == nil {
		t.Fatal("a named env file that does not exist must be an error")
	}
}

func TestLoadAgent(t *testing.T) {
	c, err := ParseAgent(map[string]string{"WARPPULSE_HUB_URL": "wss://pulse.example/agent/ws", "WARPPULSE_AGENT_TOKEN": "wpa_x"})
	if err != nil || c.HubURL != "wss://pulse.example/agent/ws" || c.Token != "wpa_x" || c.BlockPrivate {
		t.Fatalf("got %+v %v", c, err)
	}
	for _, bad := range []map[string]string{
		{"WARPPULSE_AGENT_TOKEN": "wpa_x"},
		{"WARPPULSE_HUB_URL": "wss://pulse.example/agent/ws"},
		{"WARPPULSE_HUB_URL": "https://pulse.example/agent/ws", "WARPPULSE_AGENT_TOKEN": "wpa_x"},
		{"WARPPULSE_HUB_URL": "wss://p/agent/ws", "WARPPULSE_AGENT_TOKEN": "wpa_x", "WARPPULSE_WATCHDOG": `{"topic":"ops"}`},
	} {
		if _, err := ParseAgent(bad); err == nil {
			t.Fatalf("expected error for %v", bad)
		}
	}
}
