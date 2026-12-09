package buildinfo

import (
	"strings"
	"testing"
)

func TestComparePackageBuild(t *testing.T) {
	commit := strings.Repeat("a", 40)
	otherCommit := strings.Repeat("b", 40)
	release := Info{Version: "1.2.3~rc.1+local-1", Commit: commit, BuildTime: "ignored"}
	for _, tc := range []struct {
		name      string
		running   Info
		installed *PackageIdentity
		want      Relationship
	}{
		{"same", release, &PackageIdentity{release.Version, commit}, RelationshipSameBuild},
		{"version differs", release, &PackageIdentity{"1.2.2", commit}, RelationshipDifferentBuild},
		{"commit differs", release, &PackageIdentity{release.Version, otherCommit}, RelationshipDifferentBuild},
		{"not installed", release, nil, RelationshipUnknown},
		{"development build", Info{Version: "dev", Commit: commit}, &PackageIdentity{release.Version, commit}, RelationshipUnknown},
		{"short running commit", Info{Version: release.Version, Commit: commit[:7]}, &PackageIdentity{release.Version, commit}, RelationshipUnknown},
		{"unknown package version", release, &PackageIdentity{"unknown", commit}, RelationshipUnknown},
		{"no trimming", release, &PackageIdentity{release.Version + " ", commit}, RelationshipUnknown},
		{"bounded version", release, &PackageIdentity{strings.Repeat("1", 65), commit}, RelationshipUnknown},
		{"non-ASCII version", release, &PackageIdentity{"1.é", commit}, RelationshipUnknown},
		{"uppercase hash", release, &PackageIdentity{release.Version, strings.ToUpper(commit)}, RelationshipUnknown},
		{"not hex", release, &PackageIdentity{release.Version, strings.Repeat("z", 40)}, RelationshipUnknown},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := ComparePackageBuild(tc.running, tc.installed); got != tc.want {
				t.Errorf("ComparePackageBuild() = %q; want %q", got, tc.want)
			}
		})
	}
}
