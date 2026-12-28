package groupreview

import (
	"context"
	"net/http"
	"net/netip"
	"time"

	"usecloudos/backend/internal/appmanager"
	"usecloudos/backend/internal/apppackage"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

// Ingress binds the proposed private topology to the same signed declaration
// and retained volume owners as the lifecycle. It holds no enablement state.
type Ingress struct {
	group   deployment
	network g.NetworkPlan
}

func PlanIngress(m *appmanager.Manager, release apppackage.GroupEvidence, instance g.Instance, owners g.DataOwners, retained g.DataIdentity, services g.PrivateServices) (*Ingress, error) {
	d, err := bind(m, release, instance, owners, retained)
	if err != nil {
		return nil, err
	}
	network, err := d.candidate.PlanNetwork(instance, owners, services)
	if err != nil {
		return nil, err
	}
	return &Ingress{group: d, network: network}, nil
}

// LANSelection describes the scope of the current owner choice. Supplied by
// the platform only. It is neither a stored grant nor a way to enable access.
type LANSelection struct {
	Revision string // registry.Application.Snapshot at review
	LAN      netip.Prefix
	Listener netip.Addr
	Target   g.LocalRoute
}

// LANObservation must be sampled together for this request. The owner of the
// observations supplies the earliest expiry across all evidence. No grace
// interval, fallback to an earlier observation or persisted positive result.
type LANObservation struct {
	Site              g.LocalHTTPS
	Selection         LANSelection
	Inspection        Inspection
	CoreOrigin        string
	Captured, Expires time.Time
}

// Finding is deliberately not a URL, proxy request or authorization. Even a
// match is offline only: the restricted runtime has no network.
type Finding string

const (
	Disabled     Finding = "disabled"
	Unsupported  Finding = "unsupported"
	Unverified   Finding = "unverified"
	Stale        Finding = "stale"
	OfflineMatch Finding = "offline-only"
)

// Review compares one synthetic server-side request. The platform supplies
// its clock, independently of HTTP dates, and reads its current
// evidence on every invocation, including requests sharing a TLS connection.
func (p *Ingress) Review(r *http.Request, clock func() time.Time, observe func(context.Context) (LANObservation, error)) Finding {
	if p == nil || p.group.manager == nil || r == nil || observe == nil || clock == nil || r.Context().Err() != nil {
		return Unverified
	}
	conn, ok := rootProbe(r, p.network.Hostname())
	if !ok {
		return Unsupported
	}
	ctx := r.Context()
	started := clock()
	v, err := observe(ctx)
	sampled := clock()
	if err != nil || ctx.Err() != nil {
		return Unverified
	}
	if !v.Site.Enabled {
		return Disabled
	}
	if started.IsZero() || v.Captured.IsZero() || v.Expires.IsZero() || v.Captured.Before(started) || sampled.Before(v.Captured) || !sampled.Before(v.Expires) {
		return Stale
	}
	if !separateCore(v.CoreOrigin, conn.SNI) {
		return Unsupported
	}
	scope := v.Selection
	if scope.Revision == "" || scope.LAN != v.Site.LAN || scope.Listener != v.Site.Listener || scope.Target.Frontend.Instance != p.group.instance {
		return Stale
	}
	live := p.group.inspectMembers(v.Inspection, nil)
	if live == nil || v.Inspection.Roots.AppData != p.group.manager.DataRoot {
		return Unverified
	}
	members := make(map[g.Member]g.ServiceObservation, len(live))
	for id, s := range live {
		members[g.Member{Instance: p.group.instance, Service: id}] = s
	}
	rows, err := p.group.manager.Repository.List(ctx)
	if err != nil || ctx.Err() != nil {
		return Unverified
	}
	publisher := Publisher(ctx, p.group.manager, p.group.instance.Digest, p.group.signature)
	revisionChanged := false
	check := func(row registry.Application) error {
		if !p.group.matches(row) || row.UpdatedAt.IsZero() {
			return registry.ErrNotFound
		}
		if row.UpdatedAt.After(v.Captured) || row.Snapshot() != scope.Revision {
			revisionChanged = true
			return registry.ErrNotFound
		}
		return publisher(row)
	}
	route, err := p.network.ReviewHTTPS(v.Site, conn, members, v.Inspection.Roots, rows, p.group.retained, check)
	if revisionChanged {
		return Stale
	}
	if err != nil || route != scope.Target || ctx.Err() != nil {
		return Unverified
	}
	if checked := clock(); checked.Before(sampled) || !checked.Before(v.Expires) {
		return Stale
	}
	return OfflineMatch
}
