// Package config reads the engine's and the agent's WARPPULSE_* settings: the process
// environment over an optional .env file, parsed into typed structs and validated once at
// startup, so a bad deployment fails fast and lists every problem at once.
package config

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"maps"
	"net/url"
	"os"
	"runtime/debug"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/caarlos0/env/v11"
	"github.com/joho/godotenv"
)

// Version is set at build time with -ldflags "-X .../internal/config.Version=v1.2.3";
// binaries built with `go install` report their module version instead of "dev".
var Version = "dev"

func init() {
	if bi, ok := debug.ReadBuildInfo(); ok && Version == "dev" && bi.Main.Version != "" && bi.Main.Version != "(devel)" {
		Version = bi.Main.Version
	}
}

// DefaultEnvFile is read when it exists; a file named with -env-file must exist.
const DefaultEnvFile = ".env"

type Config struct {
	Port          string     `env:"WARPPULSE_ENGINE_PORT" envDefault:"8080"`
	DBPath        string     `env:"WARPPULSE_DB_PATH" envDefault:"./data/warppulse.db"`
	InternalKey   string     `env:"WARPPULSE_INTERNAL_KEY,required,notEmpty"`
	SecretKey     string     `env:"WARPPULSE_SECRET_KEY,required,notEmpty"`
	BaseURL       string     `env:"WARPPULSE_BASE_URL"`
	BlockPrivate  bool       `env:"WARPPULSE_BLOCK_PRIVATE_TARGETS"`
	RetentionDays int        `env:"WARPPULSE_RAW_RETENTION_DAYS" envDefault:"30"`
	MaxConcurrent int        `env:"WARPPULSE_MAX_CONCURRENT_CHECKS" envDefault:"64"`
	SMTPHost      string     `env:"WARPPULSE_SMTP_HOST"`
	SMTPPort      string     `env:"WARPPULSE_SMTP_PORT" envDefault:"587"`
	SMTPUsername  string     `env:"WARPPULSE_SMTP_USERNAME"`
	SMTPPassword  string     `env:"WARPPULSE_SMTP_PASSWORD"`
	SMTPFrom      string     `env:"WARPPULSE_SMTP_FROM"`
	LogLevel      slog.Level `env:"WARPPULSE_LOG_LEVEL" envDefault:"info"`  // debug, info, warn or error
	LogFormat     string     `env:"WARPPULSE_LOG_FORMAT" envDefault:"text"` // text, logfmt or json
	// Mounted Docker socket for container logs in incident snapshots; empty = metrics only.
	DockerSocket string `env:"WARPPULSE_DOCKER_SOCKET"`
	// Workspace (id or slug) that gets monitors from container labels on this host; needs DockerSocket.
	DiscoveryOrg string `env:"WARPPULSE_DISCOVERY_ORG"`
	// E-mail each workspace's owners, admins and clients a monthly SLA summary.
	MonthlyReports bool `env:"WARPPULSE_MONTHLY_REPORTS"`
	// Standard OpenTelemetry variables: push monitor gauges over OTLP/HTTP when set.
	OTLPEndpoint string `env:"OTEL_EXPORTER_OTLP_ENDPOINT"`
	OTLPHeaders  string `env:"OTEL_EXPORTER_OTLP_HEADERS"`
}

// Load reads the environment over envFile ("" = DefaultEnvFile when present) and validates it.
func Load(envFile string) (Config, error) {
	environ, err := environment(envFile)
	if err != nil {
		return Config{}, err
	}
	return Parse(environ)
}

// Parse builds and validates a Config from environ (a literal map in tests).
func Parse(environ map[string]string) (Config, error) {
	var c Config
	if err := env.ParseWithOptions(&c, env.Options{Environment: environ}); err != nil {
		return c, err
	}
	c.BaseURL = strings.TrimRight(c.BaseURL, "/")
	return c, errors.Join(
		validPort("WARPPULSE_ENGINE_PORT", c.Port),
		validPort("WARPPULSE_SMTP_PORT", c.SMTPPort),
		atLeast("WARPPULSE_RAW_RETENTION_DAYS", c.RetentionDays, 1),
		atLeast("WARPPULSE_MAX_CONCURRENT_CHECKS", c.MaxConcurrent, 1),
		validURL("WARPPULSE_BASE_URL", c.BaseURL, "http", "https"),
		validFormat(c.LogFormat),
	)
}

func (c Config) RawRetention() time.Duration { return time.Duration(c.RetentionDays) * 24 * time.Hour }

// AgentConfig is warppulse-agent's environment.
type AgentConfig struct {
	HubURL       string     `env:"WARPPULSE_HUB_URL,required,notEmpty"` // wss://pulse.example.com/agent/ws
	Token        string     `env:"WARPPULSE_AGENT_TOKEN,required,notEmpty"`
	BlockPrivate bool       `env:"WARPPULSE_BLOCK_PRIVATE_TARGETS"`
	LogLevel     slog.Level `env:"WARPPULSE_LOG_LEVEL" envDefault:"info"`
	LogFormat    string     `env:"WARPPULSE_LOG_FORMAT" envDefault:"text"`
	// Watchdog is a channel as JSON, e.g. {"type":"ntfy","topic":"ops"}; empty = no watchdog.
	Watchdog      string        `env:"WARPPULSE_WATCHDOG"`
	WatchdogAfter time.Duration `env:"WARPPULSE_WATCHDOG_AFTER" envDefault:"2m"`
	Name          string        `env:"WARPPULSE_AGENT_NAME"`
	DockerSocket  string        `env:"WARPPULSE_DOCKER_SOCKET"`
}

// LoadAgent is Load for warppulse-agent.
func LoadAgent(envFile string) (AgentConfig, error) {
	environ, err := environment(envFile)
	if err != nil {
		return AgentConfig{}, err
	}
	return ParseAgent(environ)
}

func ParseAgent(environ map[string]string) (AgentConfig, error) {
	var c AgentConfig
	if err := env.ParseWithOptions(&c, env.Options{Environment: environ}); err != nil {
		return c, err
	}
	var watchdog error
	if c.Watchdog != "" {
		var ch struct{ Type string }
		if err := json.Unmarshal([]byte(c.Watchdog), &ch); err != nil || ch.Type == "" {
			watchdog = errors.New(`WARPPULSE_WATCHDOG must be JSON with a "type", e.g. {"type":"ntfy","topic":"ops"}`)
		}
	}
	return c, errors.Join(
		validURL("WARPPULSE_HUB_URL", c.HubURL, "wss", "ws"), // ws:// only on a trusted network
		validFormat(c.LogFormat),
		watchdog,
	)
}

// environment is the process environment over the .env file: real variables win, so
// `docker run -e` and compose settings always override a stray file.
func environment(envFile string) (map[string]string, error) {
	vars, err := godotenv.Read(cmp.Or(envFile, DefaultEnvFile))
	if errors.Is(err, fs.ErrNotExist) && envFile == "" {
		vars, err = map[string]string{}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("env file: %w", err)
	}
	maps.Copy(vars, env.ToMap(os.Environ()))
	return vars, nil
}

func validPort(key, v string) error {
	if n, err := strconv.Atoi(v); err != nil || n < 1 || n > 65535 {
		return fmt.Errorf("%s must be a port number from 1 to 65535, got %q", key, v)
	}
	return nil
}

func atLeast(key string, v, least int) error {
	if v < least {
		return fmt.Errorf("%s must be at least %d, got %d", key, least, v)
	}
	return nil
}

// validURL accepts an empty value; required variables are enforced by their env tag.
func validURL(key, v string, schemes ...string) error {
	if v == "" {
		return nil
	}
	if u, err := url.Parse(v); err != nil || u.Host == "" || !slices.Contains(schemes, u.Scheme) {
		return fmt.Errorf("%s must be a %s:// URL, got %q", key, strings.Join(schemes, ":// or "), v)
	}
	return nil
}

func validFormat(v string) error {
	if !slices.Contains([]string{"text", "logfmt", "json"}, v) {
		return fmt.Errorf("WARPPULSE_LOG_FORMAT must be text, logfmt or json, got %q", v)
	}
	return nil
}
