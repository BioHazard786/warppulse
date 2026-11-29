// Command warppulse-engine runs checks, raises incidents and delivers notifications.
// It shares one SQLite file with the web app, which owns the schema.
package main

import (
	"cmp"
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/agenthub"
	"github.com/BioHazard786/warppulse/engine/internal/api"
	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/config"
	"github.com/BioHazard786/warppulse/engine/internal/discovery"
	"github.com/BioHazard786/warppulse/engine/internal/engine"
	"github.com/BioHazard786/warppulse/engine/internal/hostinfo"
	"github.com/BioHazard786/warppulse/engine/internal/logger"
	"github.com/BioHazard786/warppulse/engine/internal/notify"
	"github.com/BioHazard786/warppulse/engine/internal/otlp"
	"github.com/BioHazard786/warppulse/engine/internal/secrets"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

func main() {
	envFile := flag.String("env-file", "", "also read settings from this file (default ./"+config.DefaultEnvFile+" if present); environment variables win")
	healthcheck := flag.Bool("healthcheck", false, "probe /healthz on the local engine and exit (the image has no curl)")
	version := flag.Bool("version", false, "print the version and exit")
	flag.Parse()
	if *version {
		fmt.Println("warppulse-engine", config.Version)
		return
	}
	if *healthcheck {
		os.Exit(probe(cmp.Or(os.Getenv("WARPPULSE_ENGINE_PORT"), "8080")))
	}
	cfg, err := config.Load(*envFile)
	if err != nil {
		fmt.Fprintln(os.Stderr, "config:", err)
		os.Exit(1)
	}
	log := logger.New(os.Stdout, cfg.LogLevel, cfg.LogFormat)
	slog.SetDefault(log)

	s, err := store.Open(cfg.DBPath)
	if err != nil {
		log.Error("opening database failed", "path", cfg.DBPath, "error", err)
		os.Exit(1)
	}
	defer s.Close()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := waitForSchema(ctx, s, log); err != nil {
		log.Error("database schema not ready", "error", err)
		os.Exit(1)
	}

	box := secrets.New(cfg.SecretKey)
	hub := agenthub.New(s, box, log)
	prober := &agenthub.Prober{
		Hub:            hub,
		Local:          &check.Checker{Secrets: box, BlockPrivate: cfg.BlockPrivate},
		LocalSnapshots: &hostinfo.Collector{DockerSocket: cfg.DockerSocket},
	}
	e := engine.New(engine.Options{
		Store:          s,
		Prober:         prober,
		Snapshots:      prober,
		Discover:       discoverFunc(cfg),
		DiscoveryOrg:   cfg.DiscoveryOrg,
		MonthlyReports: cfg.MonthlyReports,
		Metrics:        metricsExporter(cfg),
		Notifier:       &notify.Sender{Secrets: box, HTTP: notifyClient(cfg), SMTP: notify.SMTPConfig{Host: cfg.SMTPHost, Port: cfg.SMTPPort, Username: cfg.SMTPUsername, Password: cfg.SMTPPassword, From: cfg.SMTPFrom}},
		BaseURL:        cfg.BaseURL,
		MaxConcurrent:  cfg.MaxConcurrent,
		RawRetention:   cfg.RawRetention(),
		Log:            log,
	})
	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           logger.Middleware(log, api.NewRouter(api.Config{Engine: e, Store: s, InternalKey: cfg.InternalKey, Agents: hub, Log: log})),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelWarn),
	}
	srv.RegisterOnShutdown(hub.Close) // Shutdown leaves hijacked websockets open
	go func() {
		log.Info("warppulse engine listening", "version", config.Version, "port", cfg.Port, "db", cfg.DBPath, "block_private", cfg.BlockPrivate)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("http server failed", "error", err)
			stop()
		}
	}()

	e.Run(ctx)

	shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdown)
	log.Info("engine stopped")
}

// waitForSchema gives the web app up to a minute to apply its migrations on first boot.
func waitForSchema(ctx context.Context, s *store.Store, log *slog.Logger) error {
	deadline := time.Now().Add(time.Minute)
	for {
		err := s.CheckSchema(ctx)
		if err == nil || time.Now().After(deadline) {
			return err
		}
		log.Warn("waiting for web app migrations", "error", err)
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(2 * time.Second):
		}
	}
}

func probe(port string) int {
	resp, err := (&http.Client{Timeout: 3 * time.Second}).Get("http://127.0.0.1:" + port + "/healthz")
	if err != nil {
		fmt.Fprintln(os.Stderr, "unhealthy:", err)
		return 1
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		fmt.Fprintln(os.Stderr, "unhealthy: HTTP", resp.StatusCode)
		return 1
	}
	return 0
}

// notifyClient applies WARPPULSE_BLOCK_PRIVATE_TARGETS to channel webhooks too, so a
// workspace admin on a shared instance cannot point a channel at internal services.
func notifyClient(cfg config.Config) *http.Client {
	if !cfg.BlockPrivate {
		return nil
	}
	return &http.Client{Timeout: 15 * time.Second, Transport: &http.Transport{
		DialContext: check.PublicDialer().DialContext,
		Proxy:       http.ProxyFromEnvironment,
	}}
}

func discoverFunc(cfg config.Config) func(context.Context) ([]discovery.Container, error) {
	if cfg.DockerSocket == "" || cfg.DiscoveryOrg == "" {
		return nil
	}
	return func(ctx context.Context) ([]discovery.Container, error) { return discovery.List(ctx, cfg.DockerSocket) }
}

func metricsExporter(cfg config.Config) engine.MetricsExporter {
	if cfg.OTLPEndpoint == "" {
		return nil
	}
	return &otlp.Exporter{Endpoint: cfg.OTLPEndpoint, Headers: otlp.ParseHeaders(cfg.OTLPHeaders)}
}
