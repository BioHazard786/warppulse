package engine

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/store"
)

// Public wording for automatic updates; must match AUTO_MESSAGES in web/src/server/domain/status-pages.ts.
var autoMessages = map[string]string{
	"open":         "We detected a problem and are looking into it.",
	"acknowledged": "We are working on it.",
	"resolved":     "This incident has been resolved.",
}

// AnnounceToSubscribers queues every new incident update for the confirmed subscribers
// of the status pages it appears on. Automatic updates use the same neutral wording as
// the public page, so subscribers never see internal names or raw errors.
func (e *Engine) AnnounceToSubscribers(ctx context.Context) {
	updates, err := e.store.UnannouncedUpdates(ctx, 100)
	if err != nil {
		e.log.Error("reading incident updates failed", "error", err)
		return
	}
	for _, u := range updates {
		if err := e.announce(ctx, u); err != nil {
			e.log.Error("announcing to subscribers failed", "update", u.ID, "error", err)
			continue // retried on the next tick
		}
	}
}

func (e *Engine) announce(ctx context.Context, u store.IncidentUpdate) error {
	pages, err := e.store.IncidentPages(ctx, u.IncidentID)
	if err != nil {
		return err
	}
	now := e.now()
	for _, p := range pages {
		title, message := u.IncidentTitle, u.Message
		if u.Source == "auto" {
			title, message = cmp.Or(p.Component, "Service")+" outage", autoMessages[u.Status]
		}
		subs, err := e.store.ConfirmedSubscribers(ctx, p.ID)
		if err != nil {
			return err
		}
		pageURL := e.baseURL + "/status/" + p.Slug
		if p.Domain != "" {
			pageURL = "https://" + p.Domain
		}
		for _, sub := range subs {
			if err := e.queueAnnouncement(ctx, p, sub, u, title, message, pageURL, now); err != nil {
				return err
			}
		}
	}
	return e.store.MarkAnnounced(ctx, u.ID, now)
}

func (e *Engine) queueAnnouncement(ctx context.Context, p store.PageAudience, sub store.Subscriber,
	u store.IncidentUpdate, title, message, pageURL string, now time.Time) error {
	if sub.Kind == "webhook" {
		body, _ := json.Marshal(map[string]any{
			"page":     map[string]string{"title": p.Title, "url": pageURL},
			"incident": map[string]string{"id": u.IncidentID, "title": title},
			"update":   map[string]any{"status": u.Status, "message": message, "createdAt": time.UnixMilli(u.CreatedAt).UTC()},
		})
		return e.store.Enqueue(ctx, "webhook", "", map[string]any{"url": sub.Target, "body": json.RawMessage(body)}, now)
	}
	unsubscribe := e.baseURL + "/api/subscribe/unsubscribe?token=" + sub.Token
	return e.store.Enqueue(ctx, "email", "", map[string]any{
		"to":      []string{sub.Target},
		"subject": fmt.Sprintf("[%s] %s: %s", p.Title, title, u.Status),
		"body":    fmt.Sprintf("%s\n\n%s\n\nUnsubscribe: %s\n", message, pageURL, unsubscribe),
		"headers": map[string]string{
			"List-Unsubscribe":      "<" + unsubscribe + ">",
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		},
	}, now)
}
