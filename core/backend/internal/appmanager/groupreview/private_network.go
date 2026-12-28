package groupreview

import (
	"context"
	"fmt"
	"sync/atomic"
	"time"

	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

// NetworkID is an opaque identity for one simulated start. It is neither
// an Engine name nor a permission. Separate starts never share the marker.
type NetworkID struct{ marker *byte }

type PrivateProfile struct{ state *privateState }
type privateState struct {
	ingress          Ingress
	managed          *Lifecycle
	order            g.GroupPlan
	id               NetworkID
	revision         string
	consent          LANSelection
	stopped, revoked atomic.Bool
}

// PrivateProfile is called on the result of PlanIngress. A zero selection
// keeps the LAN side disabled. Changing the reviewed scope needs a new profile.
func (p *Ingress) PrivateProfile(revision string, consent LANSelection) (PrivateProfile, bool) {
	if p == nil || p.group.manager == nil || p.group.manager.Repository == nil || p.network.Hostname() == "" || len(revision) != 64 {
		return PrivateProfile{}, false
	}
	if consent != (LANSelection{}) && (consent.Revision != revision || consent.Target.Frontend.Instance != p.group.instance || !consent.LAN.IsValid() || !consent.Listener.IsValid()) {
		return PrivateProfile{}, false
	}
	order, err := p.group.candidate.Plan()
	if err != nil {
		return PrivateProfile{}, false
	}
	return PrivateProfile{&privateState{ingress: *p, order: order, id: NetworkID{new(byte)}, revision: revision, consent: consent}}, true
}

func (p PrivateProfile) ID() NetworkID {
	if p.state == nil {
		return NetworkID{}
	}
	return p.state.id
}
func (p PrivateProfile) Stop() {
	if p.state != nil {
		p.state.stopped.Store(true)
	}
}
func (p PrivateProfile) RevokeLAN() {
	if p.state != nil {
		p.state.revoked.Store(true)
	}
}

// NetworkObservation must come from the platform, not the application.
// Isolated means exclusive membership, scoped DNS and default-deny routing
// were independently observed, including no host, peer or public access.
type NetworkObservation struct {
	LANObservation
	Network  NetworkID
	Isolated bool
}

type NetworkSample func(context.Context) (NetworkObservation, error)

type PrivateFlow struct {
	Network  NetworkID
	From, To g.Member
	Port     uint16
}

// AppSession is independently observed upstream evidence, never a cookie.
// Verified requires only the intended app session and no Core credentials.
type AppSession struct {
	Network            NetworkID
	Recipient          g.Member
	Verified, HostOnly bool
}

// AppExchange models a semantic observation, never a request to forward.
// HeaderNames contains every observed name, without values. No body,
// session identifier, password or upgrade key is accepted by this model.
type AppExchange struct {
	Network              NetworkID
	Target               g.LocalRoute
	TLS                  g.DirectTLS
	Origin, Root, Method string
	HeaderNames          []string
	// WebSocket evidence includes an ordinary host-only app session, scoped
	// to this exact start. Login carries no existing session.
	Session         AppSession
	UpgradeVerified bool
}

func (AppExchange) Format(s fmt.State, _ rune)   { fmt.Fprint(s, "[app exchange]") }
func (AppExchange) MarshalJSON() ([]byte, error) { return []byte("{}"), nil }

func (x AppExchange) supported(host string) bool {
	if x.Origin != "https://"+host || x.Root != "/" {
		return false
	}
	// Canonical synthetic HTTP/1.1 subsets. Unknown, duplicate, forwarded
	// and Core identity headers are unsupported, even with empty values.
	switch x.Method {
	case "POST":
		return x.Session == (AppSession{}) && !x.UpgradeVerified && len(x.HeaderNames) == 1 && x.HeaderNames[0] == "Origin"
	case "GET":
		if x.Session != (AppSession{Network: x.Network, Recipient: x.Target.Frontend, Verified: true, HostOnly: true}) || !x.UpgradeVerified || len(x.HeaderNames) != 6 {
			return false
		}
		required := map[string]bool{"Origin": true, "Cookie": true, "Upgrade": true, "Connection": true, "Sec-WebSocket-Key": true, "Sec-WebSocket-Version": true}
		for _, name := range x.HeaderNames {
			if !required[name] {
				return false
			}
			delete(required, name)
		}
		return true
	}
	return false
}

func (p PrivateProfile) ReviewTCP(ctx context.Context, f PrivateFlow, clock func() time.Time, sample NetworkSample) Finding {
	if p.state == nil || f.Network != p.ID() || !p.state.ingress.network.AllowsTCP(f.From, f.To, f.Port) {
		return Unsupported
	}
	return p.review(ctx, nil, clock, sample)
}

func (p PrivateProfile) ReviewExchange(ctx context.Context, x AppExchange, clock func() time.Time, sample NetworkSample) Finding {
	s := p.state
	if s == nil || s.consent == (LANSelection{}) || s.revoked.Load() {
		return Disabled
	}
	if x.Network != s.id || x.Target != s.consent.Target || !x.supported(s.ingress.network.Hostname()) {
		return Unsupported
	}
	return p.review(ctx, &x, clock, sample)
}

// Each decision uses one registry snapshot. Both paths check the same
// publisher and installation revision. HTTPS delegates LAN policy to the
// existing network planner, without synthesizing an anonymous root probe.
func (p PrivateProfile) review(ctx context.Context, x *AppExchange, clock func() time.Time, sample NetworkSample) Finding {
	s := p.state
	if ctx == nil || ctx.Err() != nil || clock == nil || sample == nil || s.stopped.Load() {
		return Unverified
	}
	v, now, result := sampleNetwork(ctx, s.id, clock, sample)
	if result != OfflineMatch {
		return result
	}
	d := s.ingress.group
	var live map[string]g.ServiceObservation
	if l := s.managed; l != nil {
		if x == nil || v.Inspection.Sample != nil || !l.ingressMembers() {
			return Unverified
		}
		live = d.inspect(v.Inspection, l.containers, true)
	} else {
		live = d.inspectMembers(v.Inspection, nil)
	}
	if live == nil || v.Inspection.Roots.AppData != d.manager.DataRoot {
		return Unverified
	}
	rows, err := d.manager.Repository.List(ctx)
	if err != nil || ctx.Err() != nil {
		return Unverified
	}
	publisher := Publisher(ctx, d.manager, d.instance.Digest, d.signature)
	check := func(row registry.Application) error {
		if !d.matches(row) || row.UpdatedAt.IsZero() || row.UpdatedAt.After(v.Captured) || row.Snapshot() != s.revision {
			return registry.ErrNotFound
		}
		return publisher(row)
	}
	if x == nil {
		if s.order.Observe(live).State != "ready" {
			return Unverified
		}
		current, err := d.data.CheckPlacement(v.Inspection.Roots, rows)
		if err != nil || d.retained.CheckContinuity(current) != nil {
			return Unverified
		}
		verified := false
		for _, row := range rows {
			if row.Manifest.Metadata.ID == d.instance.App {
				verified = row.Status == "running" && check(row) == nil
			}
		}
		if !verified {
			return Unverified
		}
	} else {
		if !v.Site.Enabled || s.revoked.Load() {
			return Disabled
		}
		if v.Selection != s.consent || v.Site.Listener != s.consent.Listener || v.Site.LAN != s.consent.LAN {
			return Stale
		}
		if !separateCore(v.CoreOrigin, x.TLS.SNI) {
			return Unsupported
		}
		members := map[g.Member]g.ServiceObservation{}
		for id, m := range live {
			members[g.Member{Instance: d.instance, Service: id}] = m
		}
		var route g.LocalRoute
		if s.managed != nil {
			route, err = s.ingress.network.ReviewManagedHTTPS(v.Site, x.TLS, members, v.Inspection.ServiceData, v.Inspection.Roots, rows, d.retained, check)
		} else {
			route, err = s.ingress.network.ReviewHTTPS(v.Site, x.TLS, members, v.Inspection.Roots, rows, d.retained, check)
		}
		if err != nil || route != x.Target {
			return Unverified
		}
	}
	if end := clock(); end.Before(now) || !end.Before(v.Expires) {
		return Stale
	}
	if ctx.Err() != nil || s.stopped.Load() || x != nil && s.revoked.Load() || s.managed != nil && !s.managed.ingressMembers() {
		return Unverified
	}
	return OfflineMatch
}

func sampleNetwork(ctx context.Context, id NetworkID, clock func() time.Time, sample NetworkSample) (NetworkObservation, time.Time, Finding) {
	started := clock()
	v, err := sample(ctx)
	now := clock()
	if err != nil || ctx.Err() != nil || v.Network != id || !v.Isolated {
		return NetworkObservation{}, now, Unverified
	}
	if started.IsZero() || v.Captured.IsZero() || v.Expires.IsZero() || v.Captured.Before(started) || now.Before(v.Captured) || !now.Before(v.Expires) {
		return NetworkObservation{}, now, Stale
	}
	return v, now, OfflineMatch
}
