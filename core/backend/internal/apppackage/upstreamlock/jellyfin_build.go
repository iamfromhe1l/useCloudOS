package upstreamlock

import (
	"errors"
	"regexp"
	"strings"

	"usecloudos/backend/internal/manifest"
)

// JellyfinBuildInputs is a commitment to reviewed material inventories.
// Source fields identify fixed jellyfin/{jellyfin,jellyfin-web,jellyfin-packaging}
// repositories in that order. No URLs or commands are interpreted.
type JellyfinBuildInputs struct {
	Candidate, Platform                    string
	Server, Web, Packaging, Dockerfile     string
	WebBase, ServerBase, RuntimeBase       BuildBase
	Node, NPM, Dotnet, FFmpeg              BuildTool
	Recipe, Toolchain, NPMLock, NPMClosure string
	NuGetClosure, APTSnapshot, APTClosure  string
	AdditionalDownloads                    string
}

type BuildBase struct {
	Platform, Pin string
}

type BuildTool struct {
	Version, Digest string
}

// JellyfinBuildClaims is a normalized comparison record, never a signature.
// The caller supplies an independent expectation, not a copy of the record.
type JellyfinBuildClaims struct {
	Candidate, Platform, InputDigest string
	Builder, Publisher, Attestor     string
	Repository, OutputDigest         string
}

const (
	JellyfinBuildID = "jellyfin-project-12.4-amd64-v1"
	buildPlatform   = "linux/amd64"
)

var (
	ErrBuildInputs     = errors.New("missing or inconsistent Jellyfin build inputs")
	ErrBuildEvidence   = errors.New("missing or inconsistent Jellyfin build evidence")
	ErrBuildUnverified = errors.New("matching declarations only: Jellyfin build provenance unverified")
	toolVersion        = regexp.MustCompile(`^[0-9]+[.][0-9]+[.][0-9]+([+~-][a-zA-Z0-9.+~-]+)?$`)
	buildIdentity      = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]{0,127}$`)
)

// JellyfinBuildSources returns only the known subset. This alone fails review.
func JellyfinBuildSources() JellyfinBuildInputs {
	return JellyfinBuildInputs{
		Candidate: JellyfinBuildID, Platform: buildPlatform,
		Server:     "83d0d0e7f76e23e2e085c8ff67d28b772d35967d",
		Web:        "0a580ce8df89282dfd120b6d5efb8e106da23bd5",
		Packaging:  "12a5fb713de032ee311b5ec9c2639293aa329665",
		Dockerfile: "sha256:b56d241c6380884b66132e05e7b0931060312c42088614caee01bc1cc8ed0c25",
	}
}

func buildDigest(s string) bool {
	return digest.MatchString(s) && s != "sha256:"+strings.Repeat("0", 64)
}

func declaredIdentity(id string) bool {
	switch id {
	case "unknown", "unresolved", "none", "pending", "tbd":
		return false
	}
	return buildIdentity.MatchString(id)
}

func (b BuildBase) valid(repo string) bool {
	name, d, _ := strings.Cut(b.Pin, "@")
	return b.Platform == buildPlatform && name == repo && buildDigest(d) && manifest.NamedImagePin(b.Pin)
}

// CheckJellyfinBuildInputs compares exact bytes against an independent lock
// digest before output exists. Success has no trust or execution semantics.
func CheckJellyfinBuildInputs(expected string, raw []byte) error {
	var b JellyfinBuildInputs
	k := JellyfinBuildSources()
	if !buildDigest(expected) || !decode(raw, &b) || sum(raw) != expected ||
		b.Candidate != k.Candidate || b.Platform != k.Platform || b.Server != k.Server || b.Web != k.Web || b.Packaging != k.Packaging || b.Dockerfile != k.Dockerfile ||
		!b.WebBase.valid("docker.io/library/node") || !b.ServerBase.valid("docker.io/library/debian") || !b.RuntimeBase.valid("docker.io/amd64/debian") {
		return ErrBuildInputs
	}
	// The two Debian stages may resolve to the same platform manifest.
	_, web, _ := strings.Cut(b.WebBase.Pin, "@")
	_, server, _ := strings.Cut(b.ServerBase.Pin, "@")
	_, runtime, _ := strings.Cut(b.RuntimeBase.Pin, "@")
	if web == server || web == runtime {
		return ErrBuildInputs
	}
	seen := map[string]bool{web: true, server: true, runtime: true, k.Dockerfile: true, expected: true}
	for _, tool := range []BuildTool{b.Node, b.NPM, b.Dotnet, b.FFmpeg} {
		if len(tool.Version) > 96 || !toolVersion.MatchString(tool.Version) || !buildDigest(tool.Digest) || seen[tool.Digest] {
			return ErrBuildInputs
		}
		seen[tool.Digest] = true
	}
	for _, d := range []string{b.Recipe, b.Toolchain, b.NPMLock, b.NPMClosure, b.NuGetClosure, b.APTSnapshot, b.APTClosure, b.AdditionalDownloads} {
		if !buildDigest(d) || seen[d] {
			return ErrBuildInputs
		}
		seen[d] = true
	}
	return nil
}

// ReviewJellyfinBuild always returns a non-nil HOLD. The output is one
// project OCI leaf manifest. No tag, index or official image is substituted.
func ReviewJellyfinBuild(w JellyfinBuildClaims, inputs, claims, output []byte) error {
	if err := CheckJellyfinBuildInputs(w.InputDigest, inputs); err != nil {
		return err
	}
	var got JellyfinBuildClaims
	var m imageManifest
	official, ok := JellyfinSnapshot()
	host, _, _ := strings.Cut(w.Repository, "/")
	if !ok || !decode(claims, &got) || got != w || w.Candidate != JellyfinBuildID || w.Platform != buildPlatform ||
		!declaredIdentity(w.Builder) || !declaredIdentity(w.Publisher) || !declaredIdentity(w.Attestor) ||
		!strings.Contains(host, ".") || !strings.Contains(w.Repository, "/") ||
		w.Repository == official.Repository || strings.HasSuffix(w.Repository, "/jellyfin/jellyfin") ||
		!buildDigest(w.OutputDigest) || w.OutputDigest == official.ManifestDigest || w.OutputDigest == official.IndexDigest ||
		!manifest.NamedImagePin(w.Repository+"@"+w.OutputDigest) ||
		!decode(output, &m) || sum(output) != w.OutputDigest ||
		!m.valid(Expected{Source: official.Source, Revision: official.Revision, Release: official.Release, Tag: official.Release}, w.Repository, imageType) {
		return ErrBuildEvidence
	}
	return ErrBuildUnverified
}
