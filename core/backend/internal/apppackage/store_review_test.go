package apppackage_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	r "usecloudos/backend/internal/appmanager/groupreview"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
)

type storeAuthority func() (r.StorePin, bool)

func (a storeAuthority) Current(context.Context, string, string) (r.StorePin, bool) { return a() }

type storeSource func(r.StoreLookup) (r.StoreReply, error)

func (s storeSource) Lookup(_ context.Context, q r.StoreLookup) (r.StoreReply, error) { return s(q) }

// Use the actual protected context path in memory. There is no handler
// registration, transport, client credential or connection to a database.
func storeRead(t *testing.T, s r.StoreReviewer, app, version string) r.ReviewProjection {
	t.Helper()
	req := httptest.NewRequest("GET", "http://localhost/api/v1/catalog", nil)
	req.RemoteAddr = "127.0.0.1:12345"
	var result r.ReviewProjection
	called := false
	auth.Auth{Development: true}.Protect(http.HandlerFunc(func(_ http.ResponseWriter, req *http.Request) {
		called = true
		result = s.Read(req.Context(), app, version)
	})).ServeHTTP(httptest.NewRecorder(), req)
	if !called {
		t.Fatal("missing principal")
	}
	return result
}

func storePin(f *pair) r.StorePin {
	i := f.web.Instance
	return r.StorePin{Principal: "development", Session: [16]byte{1}, App: i.App, Version: i.Version, Digest: i.Digest, Expires: f.clock().Add(time.Minute)}
}

func TestStoreRead(t *testing.T) {
	f := managedPair(t)
	pin := storePin(f)
	now := f.clock()
	s := r.StoreReviewer{Clock: f.clock, Authority: storeAuthority(func() (r.StorePin, bool) { return pin, true })}
	var saved r.StoreReply
	s.Source = storeSource(func(q r.StoreLookup) (r.StoreReply, error) {
		saved = q.Archive(f.release, now, pin.Expires)
		return saved, nil
	})
	read := func() r.ReviewProjection { return storeRead(t, s, pin.App, pin.Version) }
	want := blankProjection()
	want.Package = r.ReviewSigned
	if got := read(); got != want {
		t.Fatal(got)
	}
	for _, v := range []any{saved, pin} {
		b, err := json.Marshal(v)
		if err != nil || string(b) != "{}" || strings.Contains(fmt.Sprintf("%#v", v), pin.Digest) {
			t.Fatal("evidence leak")
		}
	}
	s.Source = storeSource(func(r.StoreLookup) (r.StoreReply, error) { return saved, nil })
	if read() != blankProjection() {
		t.Fatal("replayed response")
	}
	pin.Scope = projectionScope(f)
	s.Source = storeSource(func(q r.StoreLookup) (r.StoreReply, error) { return q.Archive(f.release, now, pin.Expires), nil })
	if read() != blankProjection() {
		t.Fatal("archive fallback")
	}
	calls := 0
	s.Source = storeSource(func(q r.StoreLookup) (r.StoreReply, error) {
		return q.Managed(f.release, now, pin.Expires, f.Lifecycle, func(context.Context) (r.NetworkObservation, error) { calls++; return f.sample, nil }), nil
	})
	got := read()
	if calls != 1 || got.Registration != r.ReviewRegistered || got.Start != r.ReviewStopped || got.Interface != r.ReviewUnknown || got.Production != r.ReviewBlocked || got.LANDefault != r.ReviewDefaultOff || got.LAN != r.ReviewUnknown {
		t.Fatal(got)
	}
}

func TestStoreAuthorization(t *testing.T) {
	f := managedPair(t)
	pin := storePin(f)
	s := r.StoreReviewer{Clock: f.clock, Authority: storeAuthority(func() (r.StorePin, bool) { return pin, true }), Source: storeSource(func(r.StoreLookup) (r.StoreReply, error) { t.Fatal("unauthorized lookup"); return r.StoreReply{}, nil })}
	if s.Read(t.Context(), pin.App, pin.Version) != blankProjection() {
		t.Fatal("anonymous")
	}
	for _, selector := range [][2]string{{"../app", pin.Version}, {pin.App, "latest"}, {"another", pin.Version}, {pin.App, "2.0.0"}} {
		if storeRead(t, s, selector[0], selector[1]) != blankProjection() {
			t.Fatal("selector")
		}
	}
	pin.Principal = "other"
	if storeRead(t, s, pin.App, pin.Version) != blankProjection() {
		t.Fatal("foreign principal")
	}
	pin = storePin(f)
	pin.Session = [16]byte{}
	if storeRead(t, s, pin.App, pin.Version) != blankProjection() {
		t.Fatal("missing session")
	}
	pin = storePin(f)
	pin.Expires = f.clock()
	if storeRead(t, s, pin.App, pin.Version) != blankProjection() {
		t.Fatal("expired permission")
	}
	s.Authority = storeAuthority(func() (r.StorePin, bool) { return storePin(f), false })
	if storeRead(t, s, pin.App, pin.Version) != blankProjection() {
		t.Fatal("permission")
	}
}

func TestStoreInvalidation(t *testing.T) {
	for _, name := range []string{"session", "revoked permission", "revision", "expired sample", "expired reply", "old observation", "other app", "other version", "wrong generation", "wrong start", "wrong pin", "unknown proof", "forged JSON", "source error", "correlation", "clock rollback", "stopped receipt", "LAN revoked", "control"} {
		t.Run(name, func(t *testing.T) {
			f, p, v, login, _ := managedExchange(t)
			pin := storePin(f)
			pin.Scope = projectionScope(f)
			pin.Exchange = true
			now := f.clock()
			captured, expires := now, pin.Expires
			proof := f.release
			want := blankProjection()
			switch name {
			case "other app":
				pin.App = "other-app"
				pin.Scope.Instance.App = pin.App
			case "other version":
				pin.Version = "99.1.2"
				pin.Scope.Instance.Version = pin.Version
			case "wrong generation":
				pin.Scope.Instance.Generation[0]++
			case "wrong start":
				pin.Scope.Start = managedPair(t).ManagedID()
			case "wrong pin":
				pin.Digest = strings.Repeat("b", 64)
				pin.Scope.Instance.Digest = pin.Digest
			case "unknown proof":
				proof = apppackage.GroupEvidence{}
			case "expired reply":
				expires = now
			case "old observation":
				v.Captured = now.Add(-time.Second)
			case "LAN revoked":
				p.RevokeLAN()
				want.LAN = r.ReviewRevoked
			}
			checks := 0
			s := r.StoreReviewer{Clock: func() time.Time { return now }}
			s.Authority = storeAuthority(func() (r.StorePin, bool) {
				checks++
				if checks > 1 {
					switch name {
					case "session":
						pin.Session[0]++
					case "revoked permission":
						return pin, false
					case "revision":
						pin.Scope.Revision = strings.Repeat("c", 64)
					case "expired sample":
						now = v.Expires
					case "clock rollback":
						now = now.Add(-time.Second)
					case "stopped receipt":
						if !f.session.Stop() {
							t.Fatal("stop")
						}
					}
				}
				return pin, true
			})
			s.Source = storeSource(func(q r.StoreLookup) (r.StoreReply, error) {
				switch name {
				case "correlation":
					q = r.StoreLookup{App: q.App, Version: q.Version}
				case "forged JSON":
					raw := []byte(`{"package":"signature-matched-offline","start":"healthy-observation","production":"allowed","interface":"exchange-matched-offline"}`)
					var forged r.StoreReply
					if json.Unmarshal(raw, &forged) == nil || json.Unmarshal(raw, &r.StorePin{}) == nil {
						t.Fatal("accepted wire evidence")
					}
					return forged, nil
				case "source error":
					return r.StoreReply{}, errors.New("synthetic-marker")
				}
				return q.Exchange(proof, captured, expires, p, login, func(context.Context) (r.NetworkObservation, error) { return v, nil }), nil
			})
			got := storeRead(t, s, pin.App, pin.Version)
			if name == "control" {
				if checks != 2 || got.Interface != r.ReviewExchangeMatch || got.LAN != r.ReviewSelected || got.Start != r.ReviewHealthy || got.Registration != r.ReviewRegistered || got.Production != r.ReviewBlocked {
					t.Fatal(got)
				}
				return
			}
			if got != want {
				t.Fatal(got)
			}
		})
	}
}
