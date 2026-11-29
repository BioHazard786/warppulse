package agenthub

import (
	"strings"
	"testing"

	"github.com/BioHazard786/warppulse/engine/internal/check"
)

func TestCombine(t *testing.T) {
	up := func(loc string, ms int) Located {
		return Located{Location: loc, OK: true, LatencyMs: ms, Message: "200 OK"}
	}
	down := func(loc string) Located {
		return Located{Location: loc, LatencyMs: 900, Message: "connection refused"}
	}
	tests := []struct {
		name         string
		in           []Located
		ok, degraded bool
		latency      int
		contains     []string
	}{
		{"single up", []Located{up("eu", 100)}, true, false, 100, []string{"eu: 200 OK"}},
		{"all up averages latency", []Located{up("eu", 100), up("us", 300)}, true, false, 200, []string{"eu: 200 OK", "us: 200 OK"}},
		{"one slow location keeps degraded", []Located{up("eu", 100), {Location: "us", OK: true, Degraded: true, LatencyMs: 5000, Message: "slow"}}, true, true, 2550, nil},
		{"all down is down", []Located{down("eu"), down("us")}, false, false, 900, []string{"eu: connection refused", "us: connection refused"}},
		{"some down is regional, not down", []Located{up("eu", 100), down("us")}, true, true, 100, []string{"failing from us", "connection refused"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Combine(tt.in)
			if got.OK != tt.ok || got.Degraded != tt.degraded || got.LatencyMs != tt.latency {
				t.Fatalf("got %+v", got)
			}
			for _, s := range tt.contains {
				if !strings.Contains(got.Message, s) {
					t.Fatalf("message %q lacks %q", got.Message, s)
				}
			}
		})
	}
}

func TestCombineKeepsEachLocation(t *testing.T) {
	got := Combine([]Located{
		{Location: "eu", OK: true, LatencyMs: 100},
		{Location: "us", LatencyMs: 900},
	})
	if len(got.Locations) != 2 || got.Locations[1] != (check.LocationResult{Location: "us", OK: false, LatencyMs: 900}) {
		t.Fatalf("locations %+v", got.Locations)
	}
}
