package engine

import (
	"context"

	"github.com/BioHazard786/warppulse/engine/internal/discovery"
)

// Discover syncs monitors from the labels of containers on the engine's own host
// into the organization named by WARPPULSE_DISCOVERY_ORG (id or slug).
func (e *Engine) Discover(ctx context.Context) {
	orgID, err := e.store.OrgID(ctx, e.discoveryOrg)
	if err != nil {
		e.log.Error("docker discovery: unknown organization", "org", e.discoveryOrg, "error", err)
		return
	}
	cs, err := e.discover(ctx)
	if err != nil {
		e.log.Warn("docker discovery failed", "error", err)
		return
	}
	ms, errs := discovery.FromContainers(cs)
	for _, err := range errs {
		e.log.Warn("ignoring container labels", "error", err)
	}
	if err := e.store.SyncDiscovered(ctx, orgID, "engine", "", ms, e.now()); err != nil {
		e.log.Error("syncing discovered monitors failed", "error", err)
	}
}
