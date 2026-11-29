package engine

import (
	"context"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/otlp"
)

// MetricsExporter pushes monitor gauges somewhere (an OTLP collector).
type MetricsExporter interface {
	Export(ctx context.Context, now time.Time, monitors []otlp.Monitor) error
}

// ExportMetrics sends every enabled monitor's current status and latency.
func (e *Engine) ExportMetrics(ctx context.Context) {
	rows, err := e.store.MonitorStatuses(ctx)
	if err != nil {
		e.log.Error("reading monitor statuses failed", "error", err)
		return
	}
	ms := make([]otlp.Monitor, 0, len(rows))
	for _, r := range rows {
		ms = append(ms, otlp.Monitor{ID: r.ID, Name: r.Name, OrgID: r.OrgID, Type: r.Type, Status: r.Status, LatencyMs: r.LatencyMs})
	}
	if err := e.metrics.Export(ctx, e.now(), ms); err != nil {
		e.log.Warn("OTLP export failed", "error", err)
	}
}
