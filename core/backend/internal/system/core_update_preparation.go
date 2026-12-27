package system

import (
	"bytes"
	"crypto/sha256"
	"time"

	"usecloudos/backend/internal/buildinfo"
)

// CorePreparationSource is an offline, read-only boundary. AssessTransition
// must independently confirm the exact pair under the supplied channel bytes.
// A different version, including an older one, is never sufficient evidence.
type CorePreparationSource interface {
	CoreUpdateChannelSnapshotTrustProvider
	InstalledCore() (buildinfo.PackageIdentity, error)
	AssessTransition(channel []byte, installed, candidate buildinfo.PackageIdentity) (CoreTransitionEvidence, error)
}

// CoreTransitionEvidence represents positive evidence, not inferred defaults.
// There is no production provider or package operation behind this contract.
type CoreTransitionEvidence struct {
	UpgradeApproved   bool
	DeploymentMatches bool
	SchemaCompatible  bool
	AppsCompatible    bool
	RecoveryVerified  bool
	ArtifactVerified  bool
	ArtifactSHA256    [sha256.Size]byte
}

// CorePreparation is comparable by value. It contains no mutable provider
// pointers, raw metadata, or authority to run a package operation.
type CorePreparation struct {
	Running        buildinfo.PackageIdentity
	Installed      buildinfo.PackageIdentity
	Candidate      buildinfo.PackageIdentity
	ChannelSHA256  [sha256.Size]byte
	ArtifactSHA256 [sha256.Size]byte
	Channel        CoreUpdateChannelSnapshotState
	Blocker        string
	Confirmed      bool
}

// PrepareCoreUpdate stops at the first unmet prerequisite. A proposal with
// no blocker still requires a separate fresh read for confirmation.
func PrepareCoreUpdate(source CorePreparationSource, raw []byte, now time.Time, running buildinfo.Info) CorePreparation {
	p := CorePreparation{
		Running: buildinfo.PackageIdentity{Version: running.Version, Commit: running.Commit},
	}
	channel := EvaluateCoreUpdateChannelSnapshot(source, bytes.Clone(raw), now, running)
	p.Channel = channel.State
	if p.Channel != CoreUpdateChannelSnapshotValid {
		p.Blocker = "CHANNEL_UNAVAILABLE"
		return p
	}
	p.ChannelSHA256 = sha256.Sum256(raw)
	if channel.Identity == buildinfo.RelationshipUnknown {
		p.Blocker = "BUILD_IDENTITY_UNKNOWN"
		return p
	}
	p.Candidate = *channel.Target
	installed, err := source.InstalledCore()
	if err != nil {
		p.Blocker = "INSTALLED_UNAVAILABLE"
		return p
	}
	p.Installed = installed
	switch buildinfo.ComparePackageBuild(running, &installed) {
	case buildinfo.RelationshipSameBuild:
		// Only this case lets us compare the channel against the installed build.
	case buildinfo.RelationshipDifferentBuild:
		p.Blocker = "RUNNING_INSTALLED_MISMATCH"
		return p
	default:
		p.Blocker = "INSTALLED_UNKNOWN"
		return p
	}
	if channel.Identity == buildinfo.RelationshipSameBuild {
		p.Blocker = "ALREADY_INSTALLED"
		return p
	}
	if installed.Version == p.Candidate.Version {
		p.Blocker = "VERSION_IDENTITY_CONFLICT"
		return p
	}
	e, err := source.AssessTransition(bytes.Clone(raw), installed, p.Candidate)
	switch {
	case err != nil:
		p.Blocker = "ASSESSMENT_UNAVAILABLE"
	case !e.UpgradeApproved:
		p.Blocker = "UPGRADE_NOT_APPROVED"
	case !e.ArtifactVerified || e.ArtifactSHA256 == [sha256.Size]byte{}:
		p.Blocker = "ARTIFACT_UNCONFIRMED"
	case !e.DeploymentMatches:
		p.Blocker = "DEPLOYMENT_UNCONFIRMED"
	case !e.SchemaCompatible:
		p.Blocker = "SCHEMA_UNCONFIRMED"
	case !e.AppsCompatible:
		p.Blocker = "APPS_UNCONFIRMED"
	case !e.RecoveryVerified:
		p.Blocker = "RECOVERY_UNCONFIRMED"
	default:
		p.ArtifactSHA256 = e.ArtifactSHA256
	}
	return p
}

// ConfirmCorePreparation compares a previously reviewed proposal with new
// evidence. It never silently substitutes a changed proposal or grants install.
func ConfirmCorePreparation(reviewed CorePreparation, source CorePreparationSource, raw []byte, now time.Time, running buildinfo.Info) CorePreparation {
	current := PrepareCoreUpdate(source, raw, now, running)
	if current.Blocker != "" {
		return current
	}
	if reviewed != current {
		current.Blocker = "REVIEW_REQUIRED"
		return current
	}
	current.Confirmed = true
	return current
}
