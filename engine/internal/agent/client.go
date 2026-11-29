// Package agent is the remote probe: it dials the engine's /agent/ws, runs the checks
// the hub sends, and answers with results. It reconnects forever with backoff.
package agent

import (
	"context"
	"log/slog"
	"math/rand/v2"
	"net/http"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/BioHazard786/warppulse/engine/internal/agenthub"
	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/discovery"
	"github.com/BioHazard786/warppulse/engine/internal/hostinfo"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

type Prober interface {
	Run(ctx context.Context, m store.Monitor) check.Result
}

type Client struct {
	URL        string // ws:// or wss:// .../agent/ws
	Token      string
	Prober     Prober // a *check.Checker whose Secrets box uses agenthub.SecretKey(Token)
	Log        *slog.Logger
	MinBackoff time.Duration // default 1s; tests shrink it
	Watchdog   *Watchdog     // optional: alerts locally when the hub goes silent
	Snapshots  agenthub.Collector
	// Discover lists labelled containers (discovery.List); nil = no Docker discovery.
	Discover      func(context.Context) ([]discovery.Container, error)
	DiscoverEvery time.Duration // default 1m
}

const maxBackoff = time.Minute

// Run blocks until ctx is cancelled.
func (c *Client) Run(ctx context.Context) {
	minBackoff := c.MinBackoff
	if minBackoff == 0 {
		minBackoff = time.Second
	}
	backoff := minBackoff
	if c.Watchdog != nil {
		c.Watchdog.Check(ctx, time.Now()) // arms the timer, so a hub never reached still alerts
		go func() {
			t := time.NewTicker(10 * time.Second)
			defer t.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case now := <-t.C:
					c.Watchdog.Check(ctx, now)
				}
			}
		}()
	}
	for {
		start := time.Now()
		err := c.session(ctx)
		if ctx.Err() != nil {
			return
		}
		if time.Since(start) > maxBackoff {
			backoff = minBackoff // it was a healthy session, retry quickly
		}
		c.Log.Warn("hub connection lost", "error", err, "retry_in", backoff)
		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff + rand.N(backoff/2+1)):
		}
		backoff = min(backoff*2, maxBackoff)
	}
}

func (c *Client) session(ctx context.Context) error {
	ws, _, err := websocket.Dial(ctx, c.URL, &websocket.DialOptions{
		HTTPHeader: http.Header{"Authorization": {"Bearer " + c.Token}},
	})
	if err != nil {
		return err
	}
	defer ws.CloseNow()
	ws.SetReadLimit(1 << 20)
	c.Log.Info("connected to hub", "url", c.URL)
	c.heard()

	sctx, cancel := context.WithCancel(ctx)
	defer cancel()
	send := func(m agenthub.Message) error { // Conn writes are safe from many goroutines
		wctx, cancel := context.WithTimeout(sctx, 10*time.Second)
		defer cancel()
		return wsjson.Write(wctx, ws, m)
	}
	if c.Discover != nil {
		go c.discoverLoop(sctx, send)
	}
	go func() {
		t := time.NewTicker(agenthub.PingEvery)
		defer t.Stop()
		for {
			select {
			case <-sctx.Done():
				return
			case <-t.C:
				if send(agenthub.Message{Type: "ping"}) != nil {
					ws.CloseNow() // unblocks Read below
					return
				}
			}
		}
	}()

	for {
		var msg agenthub.Message
		rctx, rcancel := context.WithTimeout(sctx, agenthub.ReadTimeout)
		err := wsjson.Read(rctx, ws, &msg)
		rcancel()
		if err != nil {
			return err
		}
		c.heard()
		if msg.Type == "snapshot" {
			go func(id, container string) {
				snap := hostinfo.Snapshot{Errors: []string{"snapshots are not enabled on this agent"}}
				if c.Snapshots != nil {
					snap = c.Snapshots.Collect(sctx, container)
				}
				if err := send(agenthub.Message{Type: "snapshotResult", ID: id, Snapshot: &snap}); err != nil {
					c.Log.Warn("sending snapshot failed", "error", err)
				}
			}(msg.ID, msg.Container)
			continue
		}
		if msg.Type != "check" || msg.Monitor == nil {
			continue
		}
		go func(id string, m store.Monitor) {
			res := c.Prober.Run(sctx, m)
			if err := send(agenthub.Message{Type: "result", ID: id, Result: &res}); err != nil {
				c.Log.Warn("sending result failed", "error", err)
			}
		}(msg.ID, msg.Monitor.Monitor())
	}
}

func (c *Client) heard() {
	if c.Watchdog != nil {
		c.Watchdog.Heard(time.Now())
	}
}

// discoverLoop reports the host's labelled containers now and then every DiscoverEvery.
func (c *Client) discoverLoop(ctx context.Context, send func(agenthub.Message) error) {
	every := c.DiscoverEvery
	if every == 0 {
		every = time.Minute
	}
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		cs, err := c.Discover(ctx)
		if err != nil {
			c.Log.Warn("docker discovery failed", "error", err)
		} else if err := send(agenthub.Message{Type: "discovered", Containers: cs}); err != nil {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}
