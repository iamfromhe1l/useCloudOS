package system

import (
	"time"

	"usecloudos/backend/internal/buildinfo"
)

// CoreUpdateChannelSnapshotState is the exact state of an offline
// release-channel snapshot evaluation. The states are distinct and stable;
// no other value may be produced.
type CoreUpdateChannelSnapshotState string

const (
	// CoreUpdateChannelSnapshotMissing means no snapshot input was supplied.
	CoreUpdateChannelSnapshotMissing CoreUpdateChannelSnapshotState = "missing"
	// CoreUpdateChannelSnapshotValid means the snapshot passed the caller-supplied
	// trust boundary and is still within its validity window.
	CoreUpdateChannelSnapshotValid CoreUpdateChannelSnapshotState = "valid"
	// CoreUpdateChannelSnapshotExpired means the snapshot is past its validity
	// window and is stale.
	CoreUpdateChannelSnapshotExpired CoreUpdateChannelSnapshotState = "expired"
	// CoreUpdateChannelSnapshotMalformed means the snapshot input or the
	// verification result is structurally unusable.
	CoreUpdateChannelSnapshotMalformed CoreUpdateChannelSnapshotState = "malformed"
	// CoreUpdateChannelSnapshotUntrusted means the snapshot was parsed but the
	// caller-supplied trust boundary did not confirm it.
	CoreUpdateChannelSnapshotUntrusted CoreUpdateChannelSnapshotState = "untrusted"
)

// CoreUpdateChannelSnapshotVerification is the typed boundary around an
// external verifier's output. The repository has no trusted Core release
// channel and no production signed-metadata envelope for channel snapshots
// (the existing app-package signature envelope is ZIP-specific), so this is
// deliberately not a production wire format or policy. It exists only so the
// pure evaluation below can be exercised with fixed synthetic fixtures and a
// caller-supplied test trust provider.
type CoreUpdateChannelSnapshotVerification struct {
	// Malformed reports a structurally unusable input or result.
	Malformed bool
	// Verified reports that the verifier confirmed the snapshot signature.
	Verified bool
	// PublisherTrusted reports that the caller-supplied trust boundary trusts
	// the snapshot publisher. Verification without trust is not trusted.
	PublisherTrusted bool
	// Target is the claimed target identity. It is preserved exactly as the
	// verifier reported it; nothing is inferred or normalized.
	Target *buildinfo.PackageIdentity
	// ExpiresAt is the non-zero end of the snapshot validity window.
	ExpiresAt time.Time
}

// CoreUpdateChannelSnapshotTrustProvider is a caller-supplied trust boundary.
// This component never provides a default trust, never reads keys, never
// touches OS trust, and never performs discovery, network, download or
// filesystem access. Only a caller-supplied test provider may be used.
type CoreUpdateChannelSnapshotTrustProvider interface {
	VerifyCoreChannelSnapshot(raw []byte) CoreUpdateChannelSnapshotVerification
}

// CoreUpdateChannelSnapshot is the read-only result of evaluating an offline
// release-channel snapshot. Identity compares builds without ordering them or
// assessing update eligibility.
type CoreUpdateChannelSnapshot struct {
	State    CoreUpdateChannelSnapshotState `json:"state"`
	Target   *buildinfo.PackageIdentity     `json:"target"`
	Identity buildinfo.Relationship         `json:"identity"`
	Reason   string                         `json:"reason"`
}

// EvaluateCoreUpdateChannelSnapshot is a pure, read-only evaluation. It uses
// only the caller-supplied trust provider, the in-memory raw input, the
// explicit clock value and the running build identity. It performs no I/O and
// mutates nothing.
func EvaluateCoreUpdateChannelSnapshot(provider CoreUpdateChannelSnapshotTrustProvider, raw []byte, now time.Time, running buildinfo.Info) CoreUpdateChannelSnapshot {
	if len(raw) == 0 {
		return CoreUpdateChannelSnapshot{
			State:    CoreUpdateChannelSnapshotMissing,
			Identity: buildinfo.RelationshipUnknown,
			Reason:   "no release-channel snapshot input was supplied",
		}
	}
	if provider == nil {
		return CoreUpdateChannelSnapshot{
			State:    CoreUpdateChannelSnapshotUntrusted,
			Identity: buildinfo.RelationshipUnknown,
			Reason:   "no release-channel snapshot verifier was supplied",
		}
	}
	if now.IsZero() {
		return CoreUpdateChannelSnapshot{
			State:    CoreUpdateChannelSnapshotMalformed,
			Identity: buildinfo.RelationshipUnknown,
			Reason:   "no release-channel snapshot evaluation time was supplied",
		}
	}
	v := provider.VerifyCoreChannelSnapshot(raw)
	switch {
	case v.Malformed:
		return CoreUpdateChannelSnapshot{
			State:    CoreUpdateChannelSnapshotMalformed,
			Identity: buildinfo.RelationshipUnknown,
			Reason:   "release-channel snapshot is malformed",
		}
	case !v.Verified || !v.PublisherTrusted:
		return CoreUpdateChannelSnapshot{
			State:    CoreUpdateChannelSnapshotUntrusted,
			Identity: buildinfo.RelationshipUnknown,
			Reason:   "release-channel snapshot was not confirmed by the trusted provider",
		}
	case v.Target == nil:
		return CoreUpdateChannelSnapshot{
			State:    CoreUpdateChannelSnapshotMalformed,
			Identity: buildinfo.RelationshipUnknown,
			Reason:   "confirmed release-channel snapshot carries no target identity",
		}
	case v.ExpiresAt.IsZero():
		return CoreUpdateChannelSnapshot{
			State:    CoreUpdateChannelSnapshotMalformed,
			Identity: buildinfo.RelationshipUnknown,
			Reason:   "confirmed release-channel snapshot carries no expiry",
		}
	case !now.Before(v.ExpiresAt):
		return CoreUpdateChannelSnapshot{
			State:    CoreUpdateChannelSnapshotExpired,
			Target:   v.Target,
			Identity: buildinfo.RelationshipUnknown,
			Reason:   "release-channel snapshot is past its validity window",
		}
	}
	identity := buildinfo.ComparePackageBuild(running, v.Target)
	return CoreUpdateChannelSnapshot{
		State:    CoreUpdateChannelSnapshotValid,
		Target:   v.Target,
		Identity: identity,
		Reason:   "release-channel snapshot is confirmed and current",
	}
}
