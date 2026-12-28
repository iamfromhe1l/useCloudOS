package upstreamlock

import (
	"bytes"
	"encoding/json/v2"
	"reflect"
	"strings"
	"testing"
)

func buildJSON(t *testing.T, v any) []byte {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func syntheticInputs() JellyfinBuildInputs {
	b := JellyfinBuildSources()
	d := func(name string) string { return sum([]byte("fixture:" + name)) }
	b.WebBase = BuildBase{buildPlatform, "docker.io/library/node@" + d("web")}
	b.ServerBase = BuildBase{buildPlatform, "docker.io/library/debian@" + d("debian")}
	b.RuntimeBase = BuildBase{buildPlatform, "docker.io/amd64/debian@" + d("debian")}
	b.Node = BuildTool{"0.0.1-test", d("node")}
	b.NPM = BuildTool{"0.0.2-test", d("npm")}
	b.Dotnet = BuildTool{"0.0.3-test", d("dotnet")}
	b.FFmpeg = BuildTool{"0.0.4-test", d("ffmpeg")}
	b.Recipe = d("recipe")
	b.Toolchain = d("tools")
	b.NPMLock = d("npm lock")
	b.NPMClosure = d("npm dependencies")
	b.NuGetClosure = d("nuget")
	b.APTSnapshot = d("snapshot")
	b.APTClosure = d("debs")
	b.AdditionalDownloads = d("other")
	return b
}

func TestJellyfinBuildInputs(t *testing.T) {
	b := syntheticInputs()
	raw := buildJSON(t, b)
	if err := CheckJellyfinBuildInputs(sum(raw), raw); err != nil {
		t.Fatal(err)
	}
	deny := func(v []byte) {
		t.Helper()
		if CheckJellyfinBuildInputs(sum(v), v) != ErrBuildInputs {
			t.Fatal("accepted invalid inputs")
		}
	}
	deny(buildJSON(t, JellyfinBuildSources()))
	for i := 0; i < reflect.TypeOf(b).NumField(); i++ {
		c := b
		reflect.ValueOf(&c).Elem().Field(i).SetZero()
		t.Run(reflect.TypeOf(b).Field(i).Name, func(t *testing.T) {
			v := buildJSON(t, c)
			if CheckJellyfinBuildInputs(sum(v), v) != ErrBuildInputs {
				t.Fatal("missing field accepted")
			}
		})
	}
	for _, change := range []func(*JellyfinBuildInputs){
		func(c *JellyfinBuildInputs) { c.Server = c.Web },
		func(c *JellyfinBuildInputs) { c.Web = c.Packaging },
		func(c *JellyfinBuildInputs) { c.Packaging = c.Server },
		func(c *JellyfinBuildInputs) { c.Dockerfile = c.Recipe },
		func(c *JellyfinBuildInputs) { c.RuntimeBase.Platform = "linux/arm64" },
		func(c *JellyfinBuildInputs) { c.WebBase.Pin = "docker.io/library/node:latest" },
		func(c *JellyfinBuildInputs) { c.ServerBase = c.RuntimeBase },
		func(c *JellyfinBuildInputs) { c.FFmpeg.Version = "latest" },
		func(c *JellyfinBuildInputs) { c.NPM.Version = "20" },
		func(c *JellyfinBuildInputs) { c.Dotnet.Digest = c.Node.Digest },
		func(c *JellyfinBuildInputs) { c.NuGetClosure = c.APTClosure },
		func(c *JellyfinBuildInputs) { c.NPMLock = "sha256:" + strings.Repeat("0", 64) },
	} {
		c := b
		change(&c)
		deny(buildJSON(t, c))
	}
	for _, prefix := range []string{`{"Web":"other",`, `{"web":"other",`, `{"Extra":null,`, `{"Project":"x",`} {
		deny(append([]byte(prefix), raw[1:]...))
	}
	deny(bytes.Repeat([]byte(" "), maxDocument+1))
	if CheckJellyfinBuildInputs(sum(raw), append(bytes.Clone(raw), ' ')) != ErrBuildInputs {
		t.Fatal("lock substitution")
	}
}

func TestJellyfinProjectOutput(t *testing.T) {
	raw := buildJSON(t, syntheticInputs())
	out := fixture("project", nil, nil, nil).leaf
	w := JellyfinBuildClaims{Candidate: JellyfinBuildID, Platform: buildPlatform, InputDigest: sum(raw),
		Builder: "fixture-builder", Publisher: "fixture-publisher", Attestor: "fixture-attestor",
		Repository: "registry.invalid/project/jellyfin", OutputDigest: sum(out)}
	claims := buildJSON(t, w)
	if err := ReviewJellyfinBuild(w, raw, claims, out); err != ErrBuildUnverified {
		t.Fatal(err)
	}
	for i := 0; i < reflect.TypeOf(w).NumField(); i++ {
		c := w
		field := reflect.ValueOf(&c).Elem().Field(i)
		field.SetString(field.String() + "x")
		if ReviewJellyfinBuild(w, raw, buildJSON(t, c), out) != ErrBuildEvidence {
			t.Fatal("substitution", i)
		}
		field.SetZero()
		if ReviewJellyfinBuild(c, raw, buildJSON(t, c), out) == ErrBuildUnverified {
			t.Fatal("absent expectation", i)
		}
	}
	if ReviewJellyfinBuild(w, nil, claims, out) != ErrBuildInputs {
		t.Fatal("missing inputs")
	}
	for _, v := range [][]byte{nil, append([]byte(`{"Builder":"other",`), claims[1:]...), append(bytes.Clone(claims), claims...)} {
		if ReviewJellyfinBuild(w, raw, v, out) != ErrBuildEvidence {
			t.Fatal("ambiguous claims")
		}
	}
	if ReviewJellyfinBuild(w, raw, claims, append(bytes.Clone(out), ' ')) != ErrBuildEvidence {
		t.Fatal("changed output")
	}
	unknown := w
	unknown.Attestor = "unknown"
	if ReviewJellyfinBuild(unknown, raw, buildJSON(t, unknown), out) != ErrBuildEvidence {
		t.Fatal("unknown attestor")
	}
	for _, repo := range []string{"registry-1.docker.io/jellyfin/jellyfin", "ghcr.io/jellyfin/jellyfin", "docker.io/jellyfin/jellyfin", "local", "host.invalid/app:latest"} {
		c := w
		c.Repository = repo
		if ReviewJellyfinBuild(c, raw, buildJSON(t, c), out) != ErrBuildEvidence {
			t.Fatal(repo)
		}
	}
	for _, v := range [][]byte{[]byte("{}"), bytes.Replace(out, []byte(imageType), []byte(dockerImage), 1), append([]byte(`{"schemaVersion":2,`), out[1:]...)} {
		c := w
		c.OutputDigest = sum(v)
		if ReviewJellyfinBuild(c, raw, buildJSON(t, c), v) != ErrBuildEvidence {
			t.Fatal("invalid manifest")
		}
	}
}
