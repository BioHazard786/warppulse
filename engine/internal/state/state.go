// Package state turns one check result into the monitor's next state and tells the
// caller whether to open or resolve an incident. Pure; no I/O.
package state

import (
	"time"

	"github.com/BioHazard786/warppulse/engine/internal/check"
	"github.com/BioHazard786/warppulse/engine/internal/store"
)

type Action int

const (
	None Action = iota
	Open
	Resolve
)

func (a Action) String() string { return [...]string{"none", "open", "resolve"}[a] }

type Input struct {
	Prev          store.State
	Result        check.Result
	Retries       int // failures tolerated before declaring the monitor down
	InMaintenance bool
	IncidentOpen  bool
	Now           time.Time
}

func Next(in Input) (store.State, Action) {
	s := in.Prev
	s.LastCheckedAt = in.Now.UnixMilli()
	s.LastLatencyMs = in.Result.LatencyMs
	s.LastMessage = in.Result.Message

	status, action := s.Status, None
	switch {
	case in.InMaintenance:
		status, s.ConsecutiveFailures = "maintenance", 0
	case in.Result.OK:
		s.ConsecutiveFailures = 0
		status = "up"
		if in.Result.Degraded {
			status = "degraded"
		}
		if in.IncidentOpen {
			action = Resolve
		}
	default:
		s.ConsecutiveFailures++
		if s.ConsecutiveFailures > in.Retries {
			status = "down"
			if !in.IncidentOpen {
				action = Open
			}
		}
	}
	if status != s.Status {
		s.Status, s.Since = status, in.Now.UnixMilli()
	}
	return s, action
}

// Retrying reports whether the monitor is between its first failure and being declared
// down, so the scheduler should re-check sooner than the normal interval.
func Retrying(s store.State, retries int) bool {
	return s.ConsecutiveFailures > 0 && s.ConsecutiveFailures <= retries
}
