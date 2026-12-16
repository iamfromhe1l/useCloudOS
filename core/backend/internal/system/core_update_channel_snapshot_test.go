package system

import (
	"testing"
	"time"

	"usecloudos/backend/internal/buildinfo"
)

// fixed synthetic fixtures: no real keys, no production format, no network.
var snapshotNow = time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC)

type stubTrustProvider struct {
	result CoreUpdateChannelSnapshotVerification
	seen   []byte
	calls  int
}

func (p *stubTrustProvider) VerifyCoreChannelSnapshot(raw []byte) CoreUpdateChannelSnapshotVerification {
	p.calls++
	p.seen = raw
	return p.result
}

func fullCommit(t *testing.T) string {
	t.Helper()
	// 40 lower-case hex characters, fixed and synthetic.
	return "299a433e11d5a4b6c7d8e9f00112233445566778"
}

func TestEvaluateChannelSnapshotMissing(t *testing.T) {
	running := buildinfo.Info{Version: "0.4.0", Commit: fullCommit(t)}
	for _, raw := range [][]byte{nil, {}} {
		got := EvaluateCoreUpdateChannelSnapshot(&stubTrustProvider{}, raw, snapshotNow, running)
		if got.State != CoreUpdateChannelSnapshotMissing || got.Target != nil || got.Identity != buildinfo.RelationshipUnknown || got.Reason == "" {
			t.Fatalf("missing input must be a distinct missing state without a target: %+v", got)
		}
	}
}

func TestEvaluateChannelSnapshotWithoutVerifier(t *testing.T) {
	running := buildinfo.Info{Version: "0.4.0", Commit: fullCommit(t)}
	got := EvaluateCoreUpdateChannelSnapshot(nil, []byte("fixture"), snapshotNow, running)
	if got.State != CoreUpdateChannelSnapshotUntrusted || got.Target != nil || got.Identity != buildinfo.RelationshipUnknown ||
		got.Reason != "no release-channel snapshot verifier was supplied" {
		t.Fatalf("snapshot without a verifier must stay untrusted: %+v", got)
	}
}

func TestEvaluateChannelSnapshotWithoutEvaluationTime(t *testing.T) {
	commit := fullCommit(t)
	running := buildinfo.Info{Version: "0.4.0", Commit: commit}
	provider := &stubTrustProvider{result: CoreUpdateChannelSnapshotVerification{
		Verified: true, PublisherTrusted: true,
		Target:    &buildinfo.PackageIdentity{Version: "0.5.0", Commit: commit},
		ExpiresAt: snapshotNow.Add(time.Hour),
	}}
	got := EvaluateCoreUpdateChannelSnapshot(provider, []byte("fixture"), time.Time{}, running)
	if got.State != CoreUpdateChannelSnapshotMalformed || got.Target != nil || got.Identity != buildinfo.RelationshipUnknown ||
		got.Reason != "no release-channel snapshot evaluation time was supplied" {
		t.Fatalf("snapshot without an evaluation time must be rejected: %+v", got)
	}
	if provider.calls != 0 {
		t.Fatal("invalid evaluation time must be rejected before calling the verifier")
	}
}

func TestEvaluateChannelSnapshotValidDifferentBuild(t *testing.T) {
	commit := fullCommit(t)
	for label, version := range map[string]string{"older": "0.3.0", "newer": "0.5.0"} {
		t.Run(label, func(t *testing.T) {
			target := &buildinfo.PackageIdentity{Version: version, Commit: commit}
			provider := &stubTrustProvider{result: CoreUpdateChannelSnapshotVerification{
				Verified: true, PublisherTrusted: true, Target: target,
				ExpiresAt: snapshotNow.Add(time.Hour),
			}}
			raw := []byte("synthetic fixture bytes")
			got := EvaluateCoreUpdateChannelSnapshot(provider, raw, snapshotNow, buildinfo.Info{Version: "0.4.0", Commit: commit})
			if got.State != CoreUpdateChannelSnapshotValid || got.Identity != buildinfo.RelationshipDifferentBuild {
				t.Fatalf("valid confirmed snapshot must report a different build: %+v", got)
			}
			if got.Target != target || got.Target.Version != version || got.Target.Commit != commit {
				t.Fatal("target identity must be preserved exactly")
			}
			if string(provider.seen) != string(raw) || provider.calls != 1 {
				t.Fatal("provider must receive the in-memory input exactly once")
			}
		})
	}
}

func TestEvaluateChannelSnapshotValidSameBuild(t *testing.T) {
	commit := fullCommit(t)
	running := buildinfo.Info{Version: "0.4.0", Commit: commit}
	provider := &stubTrustProvider{result: CoreUpdateChannelSnapshotVerification{
		Verified: true, PublisherTrusted: true,
		Target:    &buildinfo.PackageIdentity{Version: "0.4.0", Commit: commit},
		ExpiresAt: snapshotNow.Add(time.Hour),
	}}
	got := EvaluateCoreUpdateChannelSnapshot(provider, []byte("fixture"), snapshotNow, running)
	if got.State != CoreUpdateChannelSnapshotValid || got.Identity != buildinfo.RelationshipSameBuild {
		t.Fatalf("a match must remain the same build: %+v", got)
	}
}

func TestEvaluateChannelSnapshotExpired(t *testing.T) {
	commit := fullCommit(t)
	provider := &stubTrustProvider{result: CoreUpdateChannelSnapshotVerification{
		Verified: true, PublisherTrusted: true,
		Target:    &buildinfo.PackageIdentity{Version: "0.5.0", Commit: commit},
		ExpiresAt: snapshotNow,
	}}
	// Stale boundary: now == ExpiresAt is expired, one nanosecond earlier is valid.
	got := EvaluateCoreUpdateChannelSnapshot(provider, []byte("fixture"), snapshotNow, buildinfo.Info{Version: "0.4.0", Commit: commit})
	if got.State != CoreUpdateChannelSnapshotExpired || got.Identity != buildinfo.RelationshipUnknown {
		t.Fatalf("snapshot at its expiry instant must be expired: %+v", got)
	}
	if got.Target == nil || got.Target.Version != "0.5.0" {
		t.Fatal("expired snapshot must preserve the claimed target without endorsing it")
	}
	earlier := EvaluateCoreUpdateChannelSnapshot(provider, []byte("fixture"), snapshotNow.Add(-time.Nanosecond), buildinfo.Info{Version: "0.4.0", Commit: commit})
	if earlier.State != CoreUpdateChannelSnapshotValid {
		t.Fatalf("snapshot just before expiry must be valid: %+v", earlier)
	}
	later := EvaluateCoreUpdateChannelSnapshot(provider, []byte("fixture"), snapshotNow.Add(time.Nanosecond), buildinfo.Info{Version: "0.4.0", Commit: commit})
	if later.State != CoreUpdateChannelSnapshotExpired {
		t.Fatalf("snapshot after expiry must be expired: %+v", later)
	}
}

func TestEvaluateChannelSnapshotMalformedAndUntrusted(t *testing.T) {
	commit := fullCommit(t)
	running := buildinfo.Info{Version: "0.4.0", Commit: commit}
	target := &buildinfo.PackageIdentity{Version: "0.5.0", Commit: commit}
	cases := []struct {
		name string
		v    CoreUpdateChannelSnapshotVerification
		want CoreUpdateChannelSnapshotState
	}{
		{"malformed input", CoreUpdateChannelSnapshotVerification{Malformed: true}, CoreUpdateChannelSnapshotMalformed},
		{"malformed with valid-looking fields", CoreUpdateChannelSnapshotVerification{Malformed: true, Verified: true, PublisherTrusted: true, Target: target, ExpiresAt: snapshotNow.Add(time.Hour)}, CoreUpdateChannelSnapshotMalformed},
		{"unverified", CoreUpdateChannelSnapshotVerification{Target: target, ExpiresAt: snapshotNow.Add(time.Hour)}, CoreUpdateChannelSnapshotUntrusted},
		{"verified but untrusted publisher", CoreUpdateChannelSnapshotVerification{Verified: true, Target: target, ExpiresAt: snapshotNow.Add(time.Hour)}, CoreUpdateChannelSnapshotUntrusted},
		{"confirmed without expiry", CoreUpdateChannelSnapshotVerification{Verified: true, PublisherTrusted: true, Target: target}, CoreUpdateChannelSnapshotMalformed},
		{"confirmed without target", CoreUpdateChannelSnapshotVerification{Verified: true, PublisherTrusted: true, ExpiresAt: snapshotNow.Add(time.Hour)}, CoreUpdateChannelSnapshotMalformed},
	}
	for _, tc := range cases {
		got := EvaluateCoreUpdateChannelSnapshot(&stubTrustProvider{result: tc.v}, []byte("fixture"), snapshotNow, running)
		if got.State != tc.want || got.Target != nil || got.Identity != buildinfo.RelationshipUnknown || got.Reason == "" {
			t.Fatalf("%s: expected %s, got %+v", tc.name, tc.want, got)
		}
	}
}

func TestEvaluateChannelSnapshotPreservesUnknownIdentity(t *testing.T) {
	commit := fullCommit(t)
	provider := &stubTrustProvider{result: CoreUpdateChannelSnapshotVerification{
		Verified: true, PublisherTrusted: true,
		Target:    &buildinfo.PackageIdentity{Version: "0.5.0", Commit: commit},
		ExpiresAt: snapshotNow.Add(time.Hour),
	}}
	// Development running build: comparison stays unknown.
	got := EvaluateCoreUpdateChannelSnapshot(provider, []byte("fixture"), snapshotNow, buildinfo.Info{Version: "dev", Commit: "unknown"})
	if got.State != CoreUpdateChannelSnapshotValid || got.Identity != buildinfo.RelationshipUnknown {
		t.Fatalf("unknown identity must be preserved: %+v", got)
	}
	// Target with an unrecorded commit is preserved exactly, not inferred.
	unknownTargetProvider := &stubTrustProvider{result: CoreUpdateChannelSnapshotVerification{
		Verified: true, PublisherTrusted: true,
		Target:    &buildinfo.PackageIdentity{Version: "0.5.0", Commit: "unknown"},
		ExpiresAt: snapshotNow.Add(time.Hour),
	}}
	got = EvaluateCoreUpdateChannelSnapshot(unknownTargetProvider, []byte("fixture"), snapshotNow, buildinfo.Info{Version: "0.4.0", Commit: commit})
	if got.State != CoreUpdateChannelSnapshotValid || got.Identity != buildinfo.RelationshipUnknown {
		t.Fatalf("unrecorded target commit must stay unknown: %+v", got)
	}
	if got.Target == nil || got.Target.Commit != "unknown" {
		t.Fatal("target commit must be preserved as recorded")
	}
}

func TestEvaluateChannelSnapshotStatesAreDistinct(t *testing.T) {
	states := []CoreUpdateChannelSnapshotState{
		CoreUpdateChannelSnapshotMissing,
		CoreUpdateChannelSnapshotValid,
		CoreUpdateChannelSnapshotExpired,
		CoreUpdateChannelSnapshotMalformed,
		CoreUpdateChannelSnapshotUntrusted,
	}
	seen := map[CoreUpdateChannelSnapshotState]bool{}
	for _, s := range states {
		if s == "" || seen[s] {
			t.Fatalf("states must be distinct and non-empty: %q", s)
		}
		seen[s] = true
	}
}
