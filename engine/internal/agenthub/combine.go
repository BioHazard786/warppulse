package agenthub

import (
	"fmt"
	"strings"

	"github.com/BioHazard786/warppulse/engine/internal/check"
)

// Located is one location's answer for one check round.
type Located struct {
	Location string
	check.Result
}

// Combine turns per-location results into one: down only when every location fails;
// a failure seen from some locations only is "degraded (regional)", which opens no incident.
func Combine(in []Located) check.Result {
	r := combine(in)
	for _, l := range in {
		r.Locations = append(r.Locations, check.LocationResult{Location: l.Location, OK: l.OK, LatencyMs: l.LatencyMs})
	}
	return r
}

func combine(in []Located) check.Result {
	var okLat, allLat, failing []string
	var sumOK, sumAll, nOK int
	degraded := false
	for _, l := range in {
		line := l.Location + ": " + l.Message
		allLat = append(allLat, line)
		sumAll += l.LatencyMs
		if l.OK {
			okLat = append(okLat, line)
			sumOK += l.LatencyMs
			nOK++
			degraded = degraded || l.Degraded
		} else {
			failing = append(failing, line)
		}
	}
	switch {
	case nOK == 0:
		return check.Result{LatencyMs: sumAll / max(len(in), 1), Message: strings.Join(allLat, "; ")}
	case len(failing) == 0:
		return check.Result{OK: true, Degraded: degraded, LatencyMs: sumOK / nOK, Message: strings.Join(okLat, "; ")}
	default:
		locs := make([]string, 0, len(failing))
		for _, l := range in {
			if !l.OK {
				locs = append(locs, l.Location)
			}
		}
		return check.Result{
			OK: true, Degraded: true, LatencyMs: sumOK / nOK,
			Message: fmt.Sprintf("failing from %s (%s); up from %d other location(s)",
				strings.Join(locs, ", "), strings.Join(failing, "; "), nOK),
		}
	}
}
