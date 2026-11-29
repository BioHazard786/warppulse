// Package agenthub accepts remote probes (warppulse-agent) on /agent/ws, sends them
// checks to run, and combines their answers into one quorum result.
package agenthub

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/discovery"
	"github.com/BioHazard786/warppulse/engine/internal/hostinfo"
	"github.com/BioHazard786/warppulse/engine/internal/secrets"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

const (
	ReadTimeout  = 60 * time.Second // a side that hears nothing for this long drops the connection
	PingEvery    = 20 * time.Second
	writeTimeout = 10 * time.Second
	maxFrame     = 64 << 10
	maxMessage   = 1000
)

var ErrOffline = errors.New("agent not connected")

// Message is one JSON frame on /agent/ws (protocol/PROTOCOL.md §7).
type Message struct {
	// "check"/"snapshot" (hub→agent), "result"/"snapshotResult" (agent→hub), "ping" (both ways)
	Type      string             `json:"type"`
	ID        string             `json:"id,omitempty"`
	Monitor   *Job               `json:"monitor,omitempty"`
	Result    *check.Result      `json:"result,omitempty"`
	Container string             `json:"container,omitempty"`
	Snapshot  *hostinfo.Snapshot `json:"snapshot,omitempty"`
	// "discovered" (agent→hub): the agent's labelled containers; the hub parses the labels itself.
	Containers []discovery.Container `json:"containers,omitempty"`
}

// Collector takes a host snapshot; *hostinfo.Collector in production.
type Collector interface {
	Collect(ctx context.Context, container string) hostinfo.Snapshot
}

// Job is what an agent needs to run one check. Secret is sealed with the agent's key, SecretKey(token).
type Job struct {
	ID             string          `json:"id"`
	Type           string          `json:"type"`
	Config         json.RawMessage `json:"config"`
	Secret         string          `json:"secret,omitempty"`
	TimeoutSeconds int             `json:"timeoutSeconds"`
}

func (j Job) Monitor() store.Monitor {
	return store.Monitor{ID: j.ID, Type: j.Type, Config: j.Config, Secret: j.Secret, TimeoutSeconds: j.TimeoutSeconds}
}

// SecretKey is the key text an agent's secrets are sealed with: hex SHA-256 of its token,
// which the engine knows (token_hash) and the agent can compute, so no shared key leaves the hub.
func SecretKey(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

type Hub struct {
	TouchEvery time.Duration // how often last_seen_at is bumped and a ping sent; set before serving

	store   *store.Store
	secrets *secrets.Box
	log     *slog.Logger
	seq     atomic.Uint64

	mu    sync.Mutex
	conns map[string]*conn
}

type conn struct {
	agent   store.Agent
	box     *secrets.Box
	ws      *websocket.Conn // safe for concurrent writes
	done    chan struct{}
	mu      sync.Mutex
	pending map[string]chan Message
}

func New(s *store.Store, box *secrets.Box, log *slog.Logger) *Hub {
	return &Hub{TouchEvery: PingEvery, store: s, secrets: box, log: log, conns: map[string]*conn{}}
}

func (h *Hub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	a, err := h.store.AgentByTokenHash(r.Context(), SecretKey(token))
	if token == "" || errors.Is(err, sql.ErrNoRows) {
		http.Error(w, "unknown agent token", http.StatusUnauthorized)
		return
	}
	if err != nil {
		http.Error(w, "database unavailable", http.StatusServiceUnavailable)
		return
	}
	// Agents are not browsers and authenticate with a bearer token, so Origin is irrelevant.
	ws, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true})
	if err != nil {
		return // Accept has written the error response
	}
	h.serve(r.Context(), a, ws)
}

// Close drops every agent connection; agents reconnect with backoff. http.Server.Shutdown
// does not touch hijacked connections, so register it with RegisterOnShutdown.
func (h *Hub) Close() {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, c := range h.conns {
		c.ws.CloseNow()
	}
}

func (h *Hub) serve(ctx context.Context, a store.Agent, ws *websocket.Conn) {
	ws.SetReadLimit(maxFrame)
	c := &conn{agent: a, box: secrets.New(a.TokenHash), ws: ws, done: make(chan struct{}), pending: map[string]chan Message{}}
	h.mu.Lock()
	if old := h.conns[a.ID]; old != nil {
		old.ws.CloseNow() // the same agent reconnected; keep the newest connection
	}
	h.conns[a.ID] = c
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		if h.conns[a.ID] == c {
			delete(h.conns, a.ID)
		}
		h.mu.Unlock()
		ws.CloseNow()
		close(c.done)
		h.log.Info("agent disconnected", "agent", a.Name, "location", a.Location)
	}()

	if !h.touch(a.ID) {
		return
	}
	h.log.Info("agent connected", "agent", a.Name, "location", a.Location)
	go h.keepalive(c)
	for {
		var msg Message
		rctx, cancel := context.WithTimeout(ctx, ReadTimeout)
		err := wsjson.Read(rctx, ws, &msg)
		cancel()
		if err != nil {
			return
		}
		if msg.Type == "discovered" {
			h.syncDiscovered(a, msg.Containers)
			continue
		}
		if msg.Type != "result" && msg.Type != "snapshotResult" {
			continue
		}
		c.mu.Lock()
		ch := c.pending[msg.ID]
		delete(c.pending, msg.ID)
		c.mu.Unlock()
		if ch != nil {
			ch <- msg // buffered; never blocks
		}
	}
}

// syncDiscovered turns an agent's container labels into monitors checked from that agent.
func (h *Hub) syncDiscovered(a store.Agent, cs []discovery.Container) {
	ms, errs := discovery.FromContainers(cs[:min(len(cs), discovery.MaxContainers)])
	for _, err := range errs {
		h.log.Warn("ignoring container labels", "agent", a.Name, "error", err)
	}
	if err := h.store.SyncDiscovered(context.Background(), a.OrgID, "agent:"+a.ID, a.ID, ms, time.Now()); err != nil {
		h.log.Error("syncing discovered monitors failed", "agent", a.Name, "error", err)
	}
}

// keepalive pings the agent and records last_seen_at; it closes the connection once
// the agent has been deleted in the dashboard.
func (h *Hub) keepalive(c *conn) {
	t := time.NewTicker(h.TouchEvery)
	defer t.Stop()
	for {
		select {
		case <-c.done:
			return
		case <-t.C:
			if !h.touch(c.agent.ID) || c.send(Message{Type: "ping"}) != nil {
				c.ws.CloseNow()
				return
			}
		}
	}
}

func (h *Hub) touch(id string) bool {
	ok, err := h.store.TouchAgent(context.Background(), id, time.Now())
	if err != nil {
		h.log.Error("recording agent last seen failed", "agent", id, "error", err)
		return true // a busy database is no reason to drop a healthy agent
	}
	return ok
}

func (c *conn) send(m Message) error {
	ctx, cancel := context.WithTimeout(context.Background(), writeTimeout)
	defer cancel()
	return wsjson.Write(ctx, c.ws, m)
}

// Online returns the connected agents among ids, in the given order.
func (h *Hub) Online(ids []string) []store.Agent {
	h.mu.Lock()
	defer h.mu.Unlock()
	var out []store.Agent
	for _, id := range ids {
		if c := h.conns[id]; c != nil {
			out = append(out, c.agent)
		}
	}
	return out
}

// Check asks one agent to run m and waits for its answer.
func (h *Hub) Check(ctx context.Context, agentID string, m store.Monitor) (check.Result, error) {
	h.mu.Lock()
	c := h.conns[agentID]
	h.mu.Unlock()
	if c == nil {
		return check.Result{}, ErrOffline
	}
	job := Job{ID: m.ID, Type: m.Type, Config: m.Config, TimeoutSeconds: m.TimeoutSeconds}
	if m.Secret != "" {
		plain, err := h.secrets.Open(m.Secret)
		if err != nil {
			return check.Result{Message: err.Error()}, nil // same failure a local check would report
		}
		if job.Secret, err = c.box.Seal(plain); err != nil {
			return check.Result{}, err
		}
	}

	timeout := time.Duration(cmp(m.TimeoutSeconds, 10))*time.Second + 5*time.Second
	reply, err := c.request(ctx, Message{Type: "check", Monitor: &job}, h.nextID(), timeout)
	if err != nil {
		return check.Result{}, err
	}
	if reply.Result == nil {
		return check.Result{}, errors.New("agent sent no result")
	}
	r := *reply.Result
	if len(r.Message) > maxMessage {
		r.Message = r.Message[:maxMessage]
	}
	return r, nil
}

// Snapshot asks one agent for host metrics and the container's last log lines.
func (h *Hub) Snapshot(ctx context.Context, agentID, container string) (hostinfo.Snapshot, error) {
	h.mu.Lock()
	c := h.conns[agentID]
	h.mu.Unlock()
	if c == nil {
		return hostinfo.Snapshot{}, ErrOffline
	}
	reply, err := c.request(ctx, Message{Type: "snapshot", Container: container}, h.nextID(), 6*time.Second)
	if err != nil {
		return hostinfo.Snapshot{}, err
	}
	if reply.Snapshot == nil {
		return hostinfo.Snapshot{}, errors.New("agent sent no snapshot")
	}
	s := *reply.Snapshot
	s.Location = c.agent.Location
	s.Logs = s.Logs[:min(len(s.Logs), 50)]
	return s, nil
}

func (h *Hub) nextID() string { return strconv.FormatUint(h.seq.Add(1), 10) }

// request sends m with id and waits for the agent's reply carrying the same id.
func (c *conn) request(ctx context.Context, m Message, id string, timeout time.Duration) (Message, error) {
	m.ID = id
	ch := make(chan Message, 1)
	c.mu.Lock()
	c.pending[id] = ch
	c.mu.Unlock()
	defer func() {
		c.mu.Lock()
		delete(c.pending, id)
		c.mu.Unlock()
	}()
	if err := c.send(m); err != nil {
		return Message{}, err
	}
	t := time.NewTimer(timeout)
	defer t.Stop()
	select {
	case r := <-ch:
		return r, nil
	case <-c.done:
		return Message{}, ErrOffline
	case <-ctx.Done():
		return Message{}, ctx.Err()
	case <-t.C:
		return Message{}, errors.New("agent did not answer in time")
	}
}

func cmp(v, fallback int) int {
	if v > 0 {
		return v
	}
	return fallback
}

// Prober runs monitors that have agents from those agents, and the rest locally.
// Snapshots follow the same rule.
type Prober struct {
	Hub   *Hub
	Local interface {
		Run(ctx context.Context, m store.Monitor) check.Result
	}
	LocalSnapshots Collector
}

// Snapshots returns one snapshot per online agent of m, or the engine's own host.
func (p *Prober) Snapshots(ctx context.Context, m store.Monitor) []hostinfo.Snapshot {
	if len(m.AgentIDs) == 0 {
		s := p.LocalSnapshots.Collect(ctx, m.Container)
		s.Location = "engine"
		return []hostinfo.Snapshot{s}
	}
	online := p.Hub.Online(m.AgentIDs)
	got := make([]*hostinfo.Snapshot, len(online))
	var wg sync.WaitGroup
	for i, a := range online {
		wg.Go(func() {
			s, err := p.Hub.Snapshot(ctx, a.ID, m.Container)
			if err != nil {
				p.Hub.log.Warn("agent snapshot failed", "agent", a.Name, "error", err)
				return
			}
			got[i] = &s
		})
	}
	wg.Wait()
	var out []hostinfo.Snapshot
	for _, s := range got {
		if s != nil {
			out = append(out, *s)
		}
	}
	return out
}

func (p *Prober) Run(ctx context.Context, m store.Monitor) check.Result {
	if len(m.AgentIDs) == 0 {
		return p.Local.Run(ctx, m)
	}
	online := p.Hub.Online(m.AgentIDs)
	answers := make([]*Located, len(online))
	var wg sync.WaitGroup
	for i, a := range online {
		wg.Go(func() {
			r, err := p.Hub.Check(ctx, a.ID, m)
			if err != nil {
				p.Hub.log.Warn("agent check failed", "agent", a.Name, "monitor", m.ID, "error", err)
				return // an agent that cannot answer is no evidence about the target
			}
			answers[i] = &Located{Location: a.Location, Result: r}
		})
	}
	wg.Wait()
	var got []Located
	for _, a := range answers {
		if a != nil {
			got = append(got, *a)
		}
	}
	if len(got) == 0 {
		r := p.Local.Run(ctx, m)
		r.Message = "no agent answered, checked from the engine: " + r.Message
		return r
	}
	return Combine(got)
}
