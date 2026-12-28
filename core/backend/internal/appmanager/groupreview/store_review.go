package groupreview

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Masterminds/semver/v3"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/manifest"
)

// StorePin is a server-owned expectation independent of the evidence provider.
// Session is a non-credential generation that changes even on same-user login.
// Scope is zero for an archive-only entry. A live selection never falls back
// to an archive result if its required observation is missing.
type StorePin struct {
	Principal, App, Version, Digest string
	Session                         [16]byte
	Expires                         time.Time
	Scope                           ReviewScope
	Exchange                        bool
}

func (StorePin) Format(s fmt.State, _ rune)   { fmt.Fprint(s, "[store review pin]") }
func (StorePin) MarshalJSON() ([]byte, error) { return []byte("{}"), nil }

func (*StorePin) UnmarshalJSON([]byte) error { return errors.New("server-only review pin") }

// StoreAuthority must check the current session and permission, trusted
// catalog revision and selected start under the platform's serialized review.
// It must not derive the digest or scope from the response being reviewed.
type StoreAuthority interface {
	Current(context.Context, string, string) (StorePin, bool)
}

// StoreLookup identifies one synchronous read. The private marker prevents
// replies from a different request being used, even for identical selectors.
type StoreLookup struct {
	App, Version string
	marker       *byte
}

type StoreSource interface {
	Lookup(context.Context, StoreLookup) (StoreReply, error)
}

// StoreReply has no wire fields. A source can supply sealed archive evidence
// and existing review handles only, never a projected status or grant.
type StoreReply struct {
	lookup            StoreLookup
	archive           apppackage.GroupEvidence
	captured, expires time.Time
	start             *Lifecycle
	ingress           ManagedIngress
	exchange          AppExchange
	sample            NetworkSample
}

func (*StoreReply) UnmarshalJSON([]byte) error { return errors.New("server-only review evidence") }
func (StoreReply) Format(s fmt.State, _ rune)  { fmt.Fprint(s, "[store review evidence]") }

func (q StoreLookup) Archive(e apppackage.GroupEvidence, captured, expires time.Time) StoreReply {
	return StoreReply{lookup: q, archive: e, captured: captured, expires: expires}
}

func (q StoreLookup) Managed(e apppackage.GroupEvidence, captured, expires time.Time, l *Lifecycle, sample NetworkSample) StoreReply {
	out := q.Archive(e, captured, expires)
	if l == nil || sample == nil {
		return StoreReply{}
	}
	out.start, out.sample = l, sample
	return out
}

func (q StoreLookup) Exchange(e apppackage.GroupEvidence, captured, expires time.Time, p ManagedIngress, x AppExchange, sample NetworkSample) StoreReply {
	out := q.Archive(e, captured, expires)
	if p.profile.state == nil || sample == nil {
		return StoreReply{}
	}
	out.ingress, out.exchange, out.sample = p, x, sample
	return out
}

// StoreReviewer belongs to server wiring only. Read accepts no body, role,
// observation, digest, evidence handle or previous display result.
type StoreReviewer struct {
	Authority StoreAuthority
	Source    StoreSource
	Clock     func() time.Time
}

func (p StorePin) matches(user, app, version string, now time.Time) bool {
	if p.Principal != user || p.Session == ([16]byte{}) || p.App != app || p.Version != version || len(p.Digest) != 64 || !now.Before(p.Expires) {
		return false
	}
	if p.Scope == (ReviewScope{}) {
		return !p.Exchange
	}
	i := p.Scope.Instance
	return i.App == app && i.Version == version && i.Digest == p.Digest && i.Generation != ([16]byte{}) && len(p.Scope.Revision) == 64 && p.Scope.Start != (NetworkID{})
}

func (s StoreReviewer) Read(ctx context.Context, app, version string) ReviewProjection {
	unknown := unknownReview()
	if ctx == nil || ctx.Err() != nil || s.Authority == nil || s.Source == nil || s.Clock == nil || !manifest.ValidID(app) || len(version) > 128 {
		return unknown
	}
	user := auth.User(ctx)
	if user.ID == "" || user.Role != "admin" {
		return unknown
	}
	if _, err := semver.StrictNewVersion(version); err != nil {
		return unknown
	}
	pin, ok := s.Authority.Current(ctx, app, version)
	started := s.Clock()
	if !ok || ctx.Err() != nil || started.IsZero() || !pin.matches(user.ID, app, version, started) {
		return unknown
	}
	q := StoreLookup{app, version, new(byte)}
	reply, err := s.Source.Lookup(ctx, q)
	now := s.Clock()
	if err != nil || ctx.Err() != nil || reply.lookup != q || reply.captured.Before(started) || now.Before(reply.captured) || !now.Before(reply.expires) || !now.Before(pin.Expires) {
		return unknown
	}
	out := ProjectArchive(app, version, pin.Digest, reply.archive)
	if out.Package != ReviewSigned {
		return unknown
	}

	// Preserve the earliest expiry through the final authorization check.
	// Sampling and projection share one observation. Never sample twice.
	until := reply.expires
	latest := now
	sample := func(ctx context.Context) (NetworkObservation, error) {
		v, err := reply.sample(ctx)
		if v.Captured.Before(now) {
			return NetworkObservation{}, errors.New("outdated observation")
		}
		latest = v.Captured
		if v.Expires.Before(until) {
			until = v.Expires
		}
		return v, err
	}
	var live *Lifecycle
	switch {
	case pin.Scope == (ReviewScope{}):
		if reply.start != nil || reply.ingress.profile.state != nil || reply.sample != nil {
			return unknown
		}
	case pin.Exchange:
		state := reply.ingress.profile.state
		if state == nil || reply.start != nil || reply.sample == nil {
			return unknown
		}
		live = state.managed
		out = reply.ingress.ProjectExchange(ctx, pin.Scope, reply.exchange, sample)
	default:
		if reply.start == nil || reply.sample == nil || reply.ingress.profile.state != nil {
			return unknown
		}
		live = reply.start
		out = live.ProjectManaged(ctx, pin.Scope, sample)
	}
	current, allowed := s.Authority.Current(ctx, app, version)
	end := s.Clock()
	if !allowed || current != pin || ctx.Err() != nil || end.Before(latest) || !end.Before(until) || !end.Before(pin.Expires) {
		return unknown
	}
	if live != nil && (live.managed == nil || live.managed.stopped) {
		return unknown
	}
	if out.Credentials == ReviewConfigured && (live == nil || !live.ingressMembers()) {
		return unknown
	}
	if pin.Exchange && reply.ingress.profile.state.revoked.Load() && out.LAN == ReviewSelected {
		return unknown
	}
	return out
}
