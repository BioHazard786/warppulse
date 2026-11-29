package engine

import "sync"

// Event is one live update streamed to the dashboard over SSE.
type Event struct {
	Type           string `json:"type"`
	MonitorID      string `json:"monitorId"`
	OrganizationID string `json:"organizationId"`
	Status         string `json:"status"`
	OK             bool   `json:"ok"`
	LatencyMs      int    `json:"latencyMs"`
	Message        string `json:"message"`
	Ts             int64  `json:"ts"`
}

type Hub struct {
	mu   sync.Mutex
	subs map[chan Event]struct{}
}

func NewHub() *Hub { return &Hub{subs: map[chan Event]struct{}{}} }

func (h *Hub) Subscribe() (<-chan Event, func()) {
	ch := make(chan Event, 64)
	h.mu.Lock()
	h.subs[ch] = struct{}{}
	h.mu.Unlock()
	return ch, func() {
		h.mu.Lock()
		delete(h.subs, ch)
		h.mu.Unlock()
	}
}

// Publish never blocks: a subscriber that falls behind misses events and catches up on refetch.
func (h *Hub) Publish(ev Event) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch := range h.subs {
		select {
		case ch <- ev:
		default:
		}
	}
}
