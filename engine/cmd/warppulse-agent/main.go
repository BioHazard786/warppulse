// Command warppulse-agent is a remote probe: it dials the engine's /agent/ws over an
// outbound connection, runs the checks it is sent and reports the results.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/agent"
	"github.com/BioHazard786/warppulse/engine/internal/agenthub"
	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/config"
	"github.com/BioHazard786/warppulse/engine/internal/discovery"
	"github.com/BioHazard786/warppulse/engine/internal/hostinfo"
	"github.com/BioHazard786/warppulse/engine/internal/logger"
	"github.com/BioHazard786/warppulse/engine/internal/notify"
	"github.com/BioHazard786/warppulse/engine/internal/secrets"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

func main() {
	envFile := flag.String("env-file", "", "also read settings from this file (default ./"+config.DefaultEnvFile+" if present); environment variables win")
	version := flag.Bool("version", false, "print the version and exit")
	flag.Parse()
	if *version {
		fmt.Println("warppulse-agent", config.Version)
		return
	}
	cfg, err := config.LoadAgent(*envFile)
	if err != nil {
		fmt.Fprintln(os.Stderr, "config:", err)
		os.Exit(1)
	}
	log := logger.New(os.Stdout, cfg.LogLevel, cfg.LogFormat)
	slog.SetDefault(log)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	log.Info("warppulse agent starting", "version", config.Version, "hub", cfg.HubURL, "block_private", cfg.BlockPrivate)
	(&agent.Client{
		URL:      cfg.HubURL,
		Token:    cfg.Token,
		Watchdog: watchdog(cfg, log),
		// Host metrics and (with WARPPULSE_DOCKER_SOCKET) container logs when an incident opens.
		Snapshots: &hostinfo.Collector{DockerSocket: cfg.DockerSocket},
		Discover:  agentDiscover(cfg.DockerSocket),
		// The hub reseals monitor secrets with a key derived from this agent's token.
		Prober: &check.Checker{Secrets: secrets.New(agenthub.SecretKey(cfg.Token)), BlockPrivate: cfg.BlockPrivate},
		Log:    log,
	}).Run(ctx)
}

// watchdog alerts through the agent's own channel when the hub is silent, because
// the engine cannot send its own "I am down" alert.
func watchdog(cfg config.AgentConfig, log *slog.Logger) *agent.Watchdog {
	if cfg.Watchdog == "" {
		return nil
	}
	var ch struct{ Type string }
	_ = json.Unmarshal([]byte(cfg.Watchdog), &ch) // validated by LoadAgent
	name := cfg.Name
	if name == "" {
		name, _ = os.Hostname()
	}
	channel := store.Channel{Type: ch.Type, Config: json.RawMessage(cfg.Watchdog), Secret: cfg.Watchdog}
	return &agent.Watchdog{
		After: cfg.WatchdogAfter,
		Alert: func(ctx context.Context, down bool, silentFor time.Duration) error {
			m := notify.Message{Event: "watchdog.up", Status: "up", Timestamp: time.Now().UTC(),
				Title: "Warppulse hub reachable again", Body: "Agent " + name + " is connected to " + cfg.HubURL + " again."}
			if down {
				m.Event, m.Status, m.Title = "watchdog.down", "down", "Warppulse hub unreachable"
				m.Body = fmt.Sprintf("Agent %s has not heard from %s for %s. Checks and alerts may be stopped.",
					name, cfg.HubURL, silentFor.Round(time.Second))
			}
			err := (&notify.Sender{}).Send(ctx, channel, m)
			if err != nil {
				log.Warn("watchdog alert failed", "error", err)
			}
			return err
		},
	}
}

// agentDiscover reports containers labelled warppulse.url; they become monitors checked from this agent.
func agentDiscover(socket string) func(context.Context) ([]discovery.Container, error) {
	if socket == "" {
		return nil
	}
	return func(ctx context.Context) ([]discovery.Container, error) { return discovery.List(ctx, socket) }
}
