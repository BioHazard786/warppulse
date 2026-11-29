package engine

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/notify"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

const maxAttempts = 8

// backoff is 30s doubling per attempt, capped at an hour.
func backoff(attempts int) time.Duration {
	if attempts >= 7 {
		return time.Hour
	}
	return min(30*time.Second<<attempts, time.Hour)
}

// DeliverOutbox sends every due item once; failures are retried later with backoff.
func (e *Engine) DeliverOutbox(ctx context.Context) {
	now := e.now()
	items, err := e.store.DueOutbox(ctx, now, 50)
	if err != nil {
		e.log.Error("reading outbox failed", "error", err)
		return
	}
	// One goroutine per channel: a dead receiver delays only its own messages, which stay in order.
	// Subscriber mail and webhooks have no channel and go out independently.
	queues := map[string][]store.OutboxItem{}
	for _, it := range items {
		key := it.ChannelID
		if key == "" {
			key = fmt.Sprint("#", it.ID)
		}
		queues[key] = append(queues[key], it)
	}
	var wg sync.WaitGroup
	for _, q := range queues {
		wg.Go(func() {
			for _, it := range q {
				e.deliverOne(ctx, now, it)
			}
		})
	}
	wg.Wait()
}

func (e *Engine) deliverOne(ctx context.Context, now time.Time, it store.OutboxItem) {
	sendCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	err := e.deliver(sendCtx, it)
	cancel()
	switch {
	case err == nil:
		err = e.store.FinishOutbox(ctx, it.ID, "sent", "")
	case it.Attempts+1 >= maxAttempts:
		e.log.Warn("giving up on notification", "outbox_id", it.ID, "error", err)
		err = e.store.FinishOutbox(ctx, it.ID, "failed", err.Error())
	default:
		e.log.Warn("notification failed, will retry", "outbox_id", it.ID, "attempt", it.Attempts+1, "error", err)
		err = e.store.RetryOutbox(ctx, it.ID, err.Error(), now.Add(backoff(it.Attempts)))
	}
	if err != nil {
		e.log.Error("updating outbox failed", "outbox_id", it.ID, "error", err)
	}
}

func (e *Engine) deliver(ctx context.Context, it store.OutboxItem) error {
	switch it.Kind {
	case "notify":
		ch, err := e.store.Channel(ctx, it.ChannelID)
		if err != nil {
			return fmt.Errorf("channel %s: %w", it.ChannelID, err)
		}
		var m notify.Message
		if err := json.Unmarshal(it.Payload, &m); err != nil {
			return err
		}
		if m.Timestamp.IsZero() {
			m.Timestamp = e.now().UTC()
		}
		return e.notifier.Send(ctx, ch, m)
	case "email":
		var p struct {
			To      []string          `json:"to"`
			Subject string            `json:"subject"`
			Body    string            `json:"body"`
			Headers map[string]string `json:"headers"`
		}
		if err := json.Unmarshal(it.Payload, &p); err != nil {
			return err
		}
		return e.notifier.Email(ctx, p.To, p.Subject, p.Body, p.Headers)
	case "webhook":
		var p struct {
			URL  string          `json:"url"`
			Body json.RawMessage `json:"body"`
		}
		if err := json.Unmarshal(it.Payload, &p); err != nil {
			return err
		}
		return e.notifier.PublicWebhook(ctx, p.URL, p.Body)
	default:
		return fmt.Errorf("unknown outbox kind %q", it.Kind)
	}
}
