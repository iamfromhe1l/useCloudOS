package appruntime

import (
	"strings"
	"testing"
)

func TestOCIImagePin(t *testing.T) {
	pin64 := "sha256:" + strings.Repeat("a", 64)
	tests := []struct {
		name string
		ref  string
		want string
		ok   bool
	}{
		{name: "simple name", ref: "alpine@" + pin64, want: pin64, ok: true},
		{name: "name with tag", ref: "nginx:1.25@" + pin64, want: pin64, ok: true},
		{name: "registry with port and tag", ref: "registry.example.com:5000/team/app:v2@" + pin64, want: pin64, ok: true},
		{name: "nested path no tag", ref: "registry.example.com:5000/team/sub/app@" + pin64, want: pin64, ok: true},
		{name: "hex digits zero to nine and a to f", ref: "img@sha256:0123456789abcdef" + strings.Repeat("f", 48), want: "sha256:0123456789abcdef" + strings.Repeat("f", 48), ok: true},
		{name: "all zeros", ref: "img@sha256:" + strings.Repeat("0", 64), want: "sha256:" + strings.Repeat("0", 64), ok: true},
		{name: "max length accepted", ref: strings.Repeat("n", 440) + "@" + pin64, want: pin64, ok: true},

		{name: "empty", ref: "", want: "", ok: false},
		{name: "over max length", ref: strings.Repeat("n", 441) + "@" + pin64, want: "", ok: false},
		{name: "tag only legacy reference", ref: "alpine:latest", want: "", ok: false},
		{name: "bare name", ref: "alpine", want: "", ok: false},
		{name: "no name before at", ref: "@" + pin64, want: "", ok: false},
		{name: "two at signs", ref: "img@" + pin64 + "@", want: "", ok: false},
		{name: "at inside digest area", ref: "img@sha256:" + strings.Repeat("a", 32) + "@" + strings.Repeat("a", 32), want: "", ok: false},
		{name: "digest 63 hex", ref: "img@sha256:" + strings.Repeat("a", 63), want: "", ok: false},
		{name: "digest 65 hex", ref: "img@sha256:" + strings.Repeat("a", 65), want: "", ok: false},
		{name: "digest empty", ref: "img@sha256:", want: "", ok: false},
		{name: "uppercase hex", ref: "img@sha256:" + strings.Repeat("A", 64), want: "", ok: false},
		{name: "non-hex character in digest", ref: "img@sha256:" + strings.Repeat("a", 63) + "g", want: "", ok: false},
		{name: "wrong algorithm sha512", ref: "img@sha512:" + strings.Repeat("a", 64), want: "", ok: false},
		{name: "algorithm case differs", ref: "img@SHA256:" + strings.Repeat("a", 64), want: "", ok: false},
		{name: "missing algorithm prefix", ref: "img@" + strings.Repeat("a", 64), want: "", ok: false},
		{name: "trailing space", ref: "img@" + pin64 + " ", want: "", ok: false},
		{name: "leading space", ref: " img@" + pin64, want: "", ok: false},
		{name: "embedded space", ref: "img name@" + pin64, want: "", ok: false},
		{name: "embedded tab", ref: "img\tname@" + pin64, want: "", ok: false},
		{name: "embedded newline", ref: "img\nname@" + pin64, want: "", ok: false},
		{name: "control byte", ref: "img\x01name@" + pin64, want: "", ok: false},
		{name: "del byte", ref: "img\x7fname@" + pin64, want: "", ok: false},
		{name: "non-ascii", ref: "imgé@" + pin64, want: "", ok: false},
		{name: "url scheme https", ref: "https://registry.example.com/app@" + pin64, want: "", ok: false},
		{name: "url scheme docker", ref: "docker://alpine@" + pin64, want: "", ok: false},
		{name: "suffix after digest", ref: "img@" + pin64 + ":tag", want: "", ok: false},
		{name: "digest hex only 64 chars but prefix shortened", ref: "img@sha256" + strings.Repeat("a", 64), want: "", ok: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := ociImagePin(tt.ref)
			if got != tt.want || ok != tt.ok {
				t.Fatalf("ociImagePin(%q) = (%q, %v), want (%q, %v)", tt.ref, got, ok, tt.want, tt.ok)
			}
		})
	}
}
