package apppackage_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	r "usecloudos/backend/internal/appmanager/groupreview"
	"usecloudos/backend/internal/apppackage"
	g "usecloudos/backend/internal/manifest/groupcandidate"
)

func projectionScope(f *pair) r.ReviewScope {
	return r.ReviewScope{Instance: f.db.Instance, Revision: f.spec.Revision, Start: f.ManagedID()}
}

func blankProjection() r.ReviewProjection {
	const u = r.ReviewUnknown
	return r.ReviewProjection{
		Package: u, Production: r.ReviewBlocked, Registration: u, Start: u,
		Config: u, Data: u, Cache: u, ReadOnlyMedia: u, Credentials: u,
		Isolation: u, LANDefault: r.ReviewDefaultOff, LAN: u, Interface: u, ConfigBackup: u, LibraryBackup: u, MediaBackup: u, Rollback: u,
	}
}

func TestReviewProjectionBoundaries(t *testing.T) {
	ctx := t.Context()
	f := managedPair(t)
	scope := projectionScope(f)
	raw, _, _ := f.release.Declaration()
	want := blankProjection()
	for _, got := range []r.ReviewProjection{
		r.ProjectArchive(scope.Instance.App, scope.Instance.Version, scope.Instance.Digest, apppackage.GroupEvidence{}),
		r.ProjectArchive(scope.Instance.App, scope.Instance.Version, strings.Repeat("a", 64), f.release),
		r.ProjectArchive("another", scope.Instance.Version, scope.Instance.Digest, f.release),
		r.ProjectCandidate("another", scope.Instance.Version, raw),
		r.ProjectCandidate(scope.Instance.App, "0.0.1", raw),
		r.ProjectCandidate(scope.Instance.App, scope.Instance.Version, nil),
		f.ProjectManaged(ctx, scope, nil),
		(*r.Lifecycle)(nil).ProjectManaged(ctx, scope, f.input.Sample),
	} {
		if got != want {
			t.Fatal(got)
		}
	}
	want.Package = r.ReviewCandidate
	if got := r.ProjectCandidate(scope.Instance.App, scope.Instance.Version, raw); got != want {
		t.Fatal(got)
	}
	want.Package = r.ReviewSigned
	if got := r.ProjectArchive(scope.Instance.App, scope.Instance.Version, scope.Instance.Digest, f.release); got != want {
		t.Fatal(got)
	}
	want.Registration, want.Start = r.ReviewRegistered, r.ReviewStopped
	want.Config, want.Data, want.Cache, want.ReadOnlyMedia = r.ReviewRetained, r.ReviewRetained, r.ReviewRetained, r.ReviewRetained
	want.Isolation, want.Credentials = r.ReviewIsolated, r.ReviewRequired
	check := func() {
		t.Helper()
		calls := 0
		got := f.ProjectManaged(ctx, scope, func(context.Context) (r.NetworkObservation, error) { calls++; return f.sample, nil })
		if calls != 1 || got != want {
			t.Fatal(calls, got, want)
		}
	}
	check()
	check()
	if !f.deliver(t, true) {
		t.Fatal("projection consumed delivery")
	}
	want.Credentials = r.ReviewUnknown // acknowledgement pending start
	check()
	if f.Advance(ctx, f.input) != (g.Step{Action: "start", Service: "database"}) {
		t.Fatal("projection advanced attempt")
	}
	want.Credentials = r.ReviewConfigured
	check()
	f.state(f.db, g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthStarting})
	want.Start = r.ReviewDegraded
	check()
	if !f.session.Stop() {
		t.Fatal("stop")
	}
	want.Credentials = r.ReviewUnknown
	check()
	if _, err := f.StopManaged(); err != nil {
		t.Fatal(err)
	}
	want = blankProjection()
	if got := f.ProjectManaged(ctx, scope, f.input.Sample); got != want {
		t.Fatal(got)
	}
}

func TestReviewProjectionRejects(t *testing.T) {
	for name, mutate := range map[string]func(*pair, *r.ReviewScope){
		"app B same digest":   func(_ *pair, s *r.ReviewScope) { s.Instance.App = "app-b" },
		"version":             func(_ *pair, s *r.ReviewScope) { s.Instance.Version = "3.4.2" },
		"digest":              func(_ *pair, s *r.ReviewScope) { s.Instance.Digest = strings.Repeat("f", 64) },
		"generation":          func(_ *pair, s *r.ReviewScope) { s.Instance.Generation[0]++ },
		"revision":            func(_ *pair, s *r.ReviewScope) { s.Revision = strings.Repeat("a", 64) },
		"start":               func(_ *pair, s *r.ReviewScope) { s.Start = r.NetworkID{} },
		"regrant":             func(f *pair, _ *r.ReviewScope) { f.row.UpdatedAt = f.clock() },
		"grant loss":          func(f *pair, _ *r.ReviewScope) { f.row.Grants = nil },
		"publisher":           func(f *pair, _ *r.ReviewScope) { f.row.PublisherRevoked = true },
		"foreign observation": func(f *pair, _ *r.ReviewScope) { f.sample.Inspection.Current.App = "other" },
		"expired":             func(f *pair, _ *r.ReviewScope) { f.sample.Expires = f.clock() },
		"future":              func(f *pair, _ *r.ReviewScope) { f.sample.Captured = f.clock().Add(time.Second) },
		"private isolation":   func(f *pair, _ *r.ReviewScope) { f.sample.Isolated = false },
		"missing area":        func(f *pair, _ *r.ReviewScope) { delete(f.sample.Inspection.ServiceData, f.web) },
		"state conflict": func(f *pair, _ *r.ReviewScope) {
			d := f.sample.Inspection.ServiceData[f.web]
			d.State.Execution = g.ExecutionAbsent
			f.sample.Inspection.ServiceData[f.web] = d
		},
		"writable media": func(f *pair, _ *r.ReviewScope) {
			a := f.sample.Inspection.ServiceData[f.web].Attached
			for j, v := range a {
				if v.Role == g.Media {
					a[j].Access = g.ReadWrite
				}
			}
		},
		"health without receipt": func(f *pair, _ *r.ReviewScope) {
			for _, m := range []g.Member{f.web, f.db} {
				f.state(m, g.ServiceObservation{Execution: g.ExecutionRunning, Health: g.HealthReady})
			}
		},
	} {
		t.Run(name, func(t *testing.T) {
			f := managedPair(t)
			scope := projectionScope(f)
			ctx := t.Context()
			if f.ProjectManaged(ctx, scope, f.input.Sample).Registration != r.ReviewRegistered {
				t.Fatal("initial observation")
			}
			mutate(f, &scope)
			if err := f.manager.Repository.Save(ctx, f.row); err != nil {
				t.Fatal(err)
			}
			if got := f.ProjectManaged(ctx, scope, f.input.Sample); got != blankProjection() {
				t.Fatal(got)
			}
		})
	}
}

func TestReviewProjectionExchange(t *testing.T) {
	f, p, v, login, ws := managedExchange(t)
	scope := projectionScope(f)
	ctx := t.Context()
	sample := func(context.Context) (r.NetworkObservation, error) { return v, nil }
	private := f.ProjectManaged(ctx, scope, f.input.Sample)
	if private.Start != r.ReviewHealthy || private.LAN != r.ReviewUnknown || private.Interface != r.ReviewUnknown || private.Credentials != r.ReviewConfigured {
		t.Fatal(private)
	}
	want := private
	want.LAN, want.Interface = r.ReviewSelected, r.ReviewExchangeMatch
	for _, x := range []r.AppExchange{login, ws} {
		if got := p.ProjectExchange(ctx, scope, x, sample); got != want {
			t.Fatal(got)
		}
	}
	if got := f.ProjectManaged(ctx, scope, sample); got != blankProjection() {
		t.Fatal("mixed inputs", got)
	}
	bad := login
	bad.Origin = "https://core.home.arpa/?token=secret"
	if got := p.ProjectExchange(ctx, scope, bad, sample); got != blankProjection() {
		t.Fatal(got)
	}
	if got := p.ProjectExchange(ctx, scope, login, func(context.Context) (r.NetworkObservation, error) { return v, errors.New("/private/token") }); got != blankProjection() {
		t.Fatal(got)
	}
	v.Expires = f.clock()
	want = blankProjection()
	want.LAN = r.ReviewStale
	if got := p.ProjectExchange(ctx, scope, login, sample); got != want {
		t.Fatal(got)
	}
	v.Expires = f.clock().Add(time.Second)
	p.RevokeLAN()
	want.LAN = r.ReviewRevoked
	if got := p.ProjectExchange(ctx, scope, login, sample); got != want {
		t.Fatal(got)
	}
}

func TestReviewProjectionSerialization(t *testing.T) {
	f, p, v, login, _ := managedExchange(t)
	scope := projectionScope(f)
	raw, err := json.Marshal(scope)
	if err != nil || string(raw) != "{}" {
		t.Fatal("scope leaked")
	}
	got := p.ProjectExchange(t.Context(), scope, login, func(context.Context) (r.NetworkObservation, error) { return v, nil })
	raw, err = json.Marshal(got)
	const want = `{"package":"signature-matched-offline","production":"blocked","registration":"registration-matched-offline","start":"healthy-observation","config":"retained-area-observed","data":"retained-area-observed","cache":"retained-area-observed","readOnlyMedia":"retained-area-observed","credentials":"delivery-confirmed-offline","isolation":"isolation-observed","lanDefault":"default-off","lan":"selection-matched-offline","interface":"exchange-matched-offline","configBackup":"unknown","libraryBackup":"unknown","mediaBackup":"unknown","rollback":"unknown"}`
	if err != nil || string(raw) != want {
		t.Fatal("unexpected display fields or values")
	}
}

func TestReviewProjectionInvalidation(t *testing.T) {
	for _, name := range []string{"stopped session", "new start", "revoked during sample", "expired during review", "cancelled"} {
		t.Run(name, func(t *testing.T) {
			f, p, v, login, _ := managedExchange(t)
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			scope := projectionScope(f)
			want := blankProjection()
			switch name {
			case "stopped session":
				if !f.session.Stop() {
					t.Fatal("session")
				}
			case "new start":
				other, err := r.BeginManaged(f.manager, f.release, scope.Instance, f.spec, f.clock)
				if err != nil {
					t.Fatal(err)
				}
				scope.Start = other.ManagedID()
			case "revoked during sample":
				want.LAN = r.ReviewRevoked
			case "expired during review":
				want.LAN = r.ReviewStale
			}
			got := p.ProjectExchange(ctx, scope, login, func(context.Context) (r.NetworkObservation, error) {
				switch name {
				case "cancelled":
					cancel()
				case "revoked during sample":
					p.RevokeLAN()
				case "expired during review":
					v.Expires = f.clock()
				}
				return v, nil
			})

			if got != want {
				t.Fatal(got, want)
			}
		})
	}
}
