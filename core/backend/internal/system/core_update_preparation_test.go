package system

import (
	"crypto/sha256"
	"errors"
	"testing"
	"time"

	"usecloudos/backend/internal/buildinfo"
)

type preparationFixture struct {
	installed buildinfo.PackageIdentity
	snapshot  CoreUpdateChannelSnapshotVerification
	evidence  CoreTransitionEvidence
	readErr   error
	assessErr error
	reads     int
	checks    int
}

func (f *preparationFixture) VerifyCoreChannelSnapshot(raw []byte) CoreUpdateChannelSnapshotVerification {
	if string(raw) != "signed" && string(raw) != "renewed" {
		return CoreUpdateChannelSnapshotVerification{}
	}
	return f.snapshot
}

func (f *preparationFixture) InstalledCore() (buildinfo.PackageIdentity, error) {
	f.reads++
	return f.installed, f.readErr
}

func (f *preparationFixture) AssessTransition(raw []byte, from, to buildinfo.PackageIdentity) (CoreTransitionEvidence, error) {
	f.checks++
	if from != f.installed || to != *f.snapshot.Target || len(raw) == 0 {
		return CoreTransitionEvidence{}, errors.New("unexpected transition")
	}
	return f.evidence, f.assessErr
}

func newPreparationFixture() (*preparationFixture, buildinfo.Info) {
	a := buildinfo.PackageIdentity{Version: "1.0", Commit: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}
	b := buildinfo.PackageIdentity{Version: "2.0", Commit: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}
	return &preparationFixture{
		installed: a,
		snapshot: CoreUpdateChannelSnapshotVerification{
			Verified: true, PublisherTrusted: true, Target: &b, ExpiresAt: snapshotNow.Add(time.Hour),
		},
		evidence: CoreTransitionEvidence{
			UpgradeApproved: true, DeploymentMatches: true, SchemaCompatible: true,
			AppsCompatible: true, RecoveryVerified: true, ArtifactVerified: true,
			ArtifactSHA256: sha256.Sum256([]byte("fixture")),
		},
	}, buildinfo.Info{Version: a.Version, Commit: a.Commit}
}

func TestCorePreparationLifecycle(t *testing.T) {
	f, running := newPreparationFixture()
	raw := []byte("signed")
	p := PrepareCoreUpdate(f, raw, snapshotNow, running)
	if p.Confirmed || p.Blocker != "" || p.Installed != f.installed || p.Candidate != *f.snapshot.Target {
		t.Fatalf("proposal: %+v", p)
	}
	confirm := func(input []byte, now time.Time) CorePreparation {
		return ConfirmCorePreparation(p, f, input, now, running)
	}
	if got := confirm(raw, snapshotNow.Add(time.Minute)); !got.Confirmed || got.Blocker != "" || f.reads != 2 || f.checks != 2 {
		t.Fatalf("fresh confirmation: %+v", got)
	}
	if got := confirm(raw, f.snapshot.ExpiresAt); got.Confirmed || got.Channel != CoreUpdateChannelSnapshotExpired || f.reads != 2 {
		t.Fatalf("expired: %+v", got)
	}
	if got := confirm([]byte("renewed"), snapshotNow); got.Confirmed || got.Blocker != "REVIEW_REQUIRED" {
		t.Fatalf("channel changed: %+v", got)
	}
	f.evidence.ArtifactSHA256[0]++
	if got := confirm(raw, snapshotNow); got.Confirmed || got.Blocker != "REVIEW_REQUIRED" {
		t.Fatalf("artifact changed: %+v", got)
	}
	f.evidence.ArtifactSHA256[0]--
	f.snapshot.Target.Version = "3.0"
	if got := confirm(raw, snapshotNow); got.Confirmed || got.Blocker != "REVIEW_REQUIRED" || p.Candidate.Version != "2.0" {
		t.Fatalf("target changed: %+v", got)
	}
	f.installed = *f.snapshot.Target
	if got := confirm(raw, snapshotNow); got.Confirmed || got.Blocker != "RUNNING_INSTALLED_MISMATCH" {
		t.Fatalf("package changed: %+v", got)
	}
}

func TestCorePreparationBlockers(t *testing.T) {
	err := errors.New("fixture unavailable")
	for _, tc := range []struct {
		code   string
		change func(*preparationFixture)
		checks int
	}{
		{"CHANNEL_UNAVAILABLE", func(f *preparationFixture) { f.snapshot.PublisherTrusted = false }, 0},
		{"BUILD_IDENTITY_UNKNOWN", func(f *preparationFixture) { f.snapshot.Target.Commit = "" }, 0},
		{"INSTALLED_UNAVAILABLE", func(f *preparationFixture) { f.readErr = err }, 0},
		{"INSTALLED_UNKNOWN", func(f *preparationFixture) { f.installed.Commit = "" }, 0},
		{"ALREADY_INSTALLED", func(f *preparationFixture) { *f.snapshot.Target = f.installed }, 0},
		{"VERSION_IDENTITY_CONFLICT", func(f *preparationFixture) { f.snapshot.Target.Version = f.installed.Version }, 0},
		{"ASSESSMENT_UNAVAILABLE", func(f *preparationFixture) { f.assessErr = err }, 1},
		{"UPGRADE_NOT_APPROVED", func(f *preparationFixture) {
			f.snapshot.Target.Version = "0.9"
			f.evidence.UpgradeApproved = false
		}, 1},
		{"UPGRADE_NOT_APPROVED", func(f *preparationFixture) { f.evidence.UpgradeApproved = false }, 1},
		{"ARTIFACT_UNCONFIRMED", func(f *preparationFixture) { f.evidence.ArtifactVerified = false }, 1},
		{"ARTIFACT_UNCONFIRMED", func(f *preparationFixture) { f.evidence.ArtifactSHA256 = [sha256.Size]byte{} }, 1},
		{"DEPLOYMENT_UNCONFIRMED", func(f *preparationFixture) { f.evidence.DeploymentMatches = false }, 1},
		{"SCHEMA_UNCONFIRMED", func(f *preparationFixture) { f.evidence.SchemaCompatible = false }, 1},
		{"APPS_UNCONFIRMED", func(f *preparationFixture) { f.evidence.AppsCompatible = false }, 1},
		{"RECOVERY_UNCONFIRMED", func(f *preparationFixture) { f.evidence.RecoveryVerified = false }, 1},
	} {
		t.Run(tc.code, func(t *testing.T) {
			f, running := newPreparationFixture()
			raw := []byte("signed")
			p := PrepareCoreUpdate(f, raw, snapshotNow, running)
			tc.change(f)
			got := ConfirmCorePreparation(p, f, raw, snapshotNow, running)
			if got.Confirmed || got.Blocker != tc.code || f.checks != 1+tc.checks {
				t.Fatalf("checks=%d result=%+v", f.checks, got)
			}
		})
	}
}

func TestCoreUpdateChecklistReview(t *testing.T) {
	f, running := newPreparationFixture()
	raw := []byte("signed")
	plan, proposal := PlanCoreUpdateWithEvidence(running, f, raw, snapshotNow, nil)
	if plan.Target == nil || *plan.Target != proposal.Candidate || plan.Blocker.Code != "REVIEW_REQUIRED" || proposal.Confirmed {
		t.Fatalf("review: %+v", plan)
	}
	plan, receipt := PlanCoreUpdateWithEvidence(running, f, raw, snapshotNow, &proposal)
	if !receipt.Confirmed || plan.Status != "prepared" || plan.Blocker.Code != "INSTALLATION_UNAVAILABLE" || len(plan.Steps) != 6 {
		t.Fatalf("confirmation: %+v", plan)
	}
	for i, step := range plan.Steps {
		if (i < 3 && step.Status != "confirmed") || (i >= 3 && step.Status != "blocked") {
			t.Fatalf("unexpected step: %+v", step)
		}
	}
	f.evidence.RecoveryVerified = false
	plan, receipt = PlanCoreUpdateWithEvidence(running, f, raw, snapshotNow, &proposal)
	if plan.Target != nil || receipt.Confirmed || plan.Blocker.Code != "RECOVERY_UNCONFIRMED" {
		t.Fatalf("lost evidence: %+v", plan)
	}
}
