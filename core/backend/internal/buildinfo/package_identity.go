package buildinfo

// PackageIdentity describes the version and commit recorded by a locally
// installed package, as opposed to the build the Core process is running.
type PackageIdentity struct {
	Version string `json:"version"`
	Commit  string `json:"commit"`
}

// Relationship classifies how the running Core build relates to a locally
// installed package. It is strictly an identity comparison: it says nothing
// about which build is newer, whether a release is trustworthy, or whether
// restarting is safe.
type Relationship string

const (
	// RelationshipSameBuild means the running build and the installed package
	// have identical, valid version and commit values.
	RelationshipSameBuild Relationship = "same-build"
	// RelationshipDifferentBuild means both sides carry valid version and
	// commit values, but they are not identical.
	RelationshipDifferentBuild Relationship = "different-build"
	// RelationshipUnknown means at least one side lacks a usable version or a
	// full commit, so no comparison can be made.
	RelationshipUnknown Relationship = "unknown"
)

// ComparePackageBuild compares the running Core build against the package
// metadata observed locally. A nil installed identity, a development or
// otherwise invalid version, or anything other than a full 40-character
// lower-case hexadecimal commit on either side yields RelationshipUnknown.
func ComparePackageBuild(running Info, installed *PackageIdentity) Relationship {
	if installed == nil {
		return RelationshipUnknown
	}
	if !validPackageVersion(running.Version) || !validPackageCommit(running.Commit) {
		return RelationshipUnknown
	}
	if !validPackageVersion(installed.Version) || !validPackageCommit(installed.Commit) {
		return RelationshipUnknown
	}
	if running.Version == installed.Version && running.Commit == installed.Commit {
		return RelationshipSameBuild
	}
	return RelationshipDifferentBuild
}

// validPackageVersion accepts an epoch-free subset of Debian version strings: 1..64 bytes,
// starting with an ASCII digit, using only ASCII alphanumerics and the
// characters . + ~ -. Values are compared exactly, with no normalization.
func validPackageVersion(version string) bool {
	if len(version) < 1 || len(version) > 64 {
		return false
	}
	if version[0] < '0' || version[0] > '9' {
		return false
	}
	for i := 1; i < len(version); i++ {
		c := version[i]
		switch {
		case c >= '0' && c <= '9',
			c >= 'a' && c <= 'z',
			c >= 'A' && c <= 'Z',
			c == '.', c == '+', c == '~', c == '-':
		default:
			return false
		}
	}
	return true
}

// validPackageCommit reports whether commit is exactly 40 lower-case
// hexadecimal characters, i.e. a full Git object ID.
func validPackageCommit(commit string) bool {
	if len(commit) != 40 {
		return false
	}
	for i := 0; i < len(commit); i++ {
		c := commit[i]
		if !(c >= '0' && c <= '9') && !(c >= 'a' && c <= 'f') {
			return false
		}
	}
	return true
}
