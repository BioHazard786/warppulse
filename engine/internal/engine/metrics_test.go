package engine

import (
	"context"
	"testing"
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/otlp"
	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

type fakeExporter struct{ got []otlp.Monitor }

func (f *fakeExporter) Export(_ context.Context, _ time.Time, ms []otlp.Monitor) error {
	f.got = ms
	return nil
}

func TestExportMetrics(t *testing.T) {
	e, _, _, m := setup(t, storetest.MonitorOpts{})
	ex := &fakeExporter{}
	e.metrics = ex
	e.Process(ctx, m, okRes())
	e.ExportMetrics(ctx)
	if len(ex.got) != 1 || ex.got[0].Status != "up" || ex.got[0].LatencyMs != 20 || ex.got[0].OrgID != "o1" {
		t.Fatalf("got %+v", ex.got)
	}
}
