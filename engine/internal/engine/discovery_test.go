package engine

import (
	"context"
	"testing"

	"github.com/BioHazard786/warppulse/engine/internal/discovery"
	"github.com/BioHazard786/warppulse/engine/internal/storetest"
)

func TestDiscoverOnEngineHost(t *testing.T) {
	s := storetest.New(t)
	storetest.Exec(t, s, `INSERT INTO organization (id, name, slug, created_at) VALUES ('o1','Acme','acme',0)`)
	e := New(Options{Store: s, Prober: &fakeProber{}, Notifier: &fakeNotifier{}, DiscoveryOrg: "acme",
		Discover: func(context.Context) ([]discovery.Container, error) {
			return []discovery.Container{{Names: []string{"/web"}, Labels: map[string]string{"warppulse.url": "https://web.example.com"}}}, nil
		}})
	e.Discover(ctx)
	if n := storetest.Count(t, s, `SELECT count(*) FROM monitors WHERE organization_id = 'o1' AND discovered_key = 'engine/web'`); n != 1 {
		t.Fatal("engine-host discovery did not create the monitor")
	}

	e.discoveryOrg = "no-such-org"
	e.Discover(ctx) // logs and does nothing
	if n := storetest.Count(t, s, `SELECT count(*) FROM monitors`); n != 1 {
		t.Fatalf("monitors = %d", n)
	}
}
