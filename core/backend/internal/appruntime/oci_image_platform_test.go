package appruntime

import (
	"errors"
	"io"
	"strings"
	"testing"
)

func TestReadOCIImagePlatform(t *testing.T) {
	valid := `{"Os":"linux","Architecture":"arm64","RepoDigests":["ignored"]}`
	for _, tt := range []struct {
		input string
		want  ociImagePlatform
	}{
		{valid, ociImagePlatform{OS: "linux", Architecture: "arm64"}},
		{`{"Os":"linux","Architecture":"arm","Variant":"v7"}`,
			ociImagePlatform{OS: "linux", Architecture: "arm", Variant: "v7"}},
		{valid + strings.Repeat(" ", ociImagePlatformMaxBytes-len(valid)),
			ociImagePlatform{OS: "linux", Architecture: "arm64"}},
	} {
		if got, err := readOCIImagePlatform(strings.NewReader(tt.input)); got != tt.want || err != nil {
			t.Fatalf("got %+v, %v; want %+v", got, err, tt.want)
		}
	}
	invalid := map[string]string{
		"trailing object":      valid + "{}",
		"oversize":             valid + strings.Repeat(" ", ociImagePlatformMaxBytes-len(valid)+1),
		"null object":          "null",
		"array":                "[]",
		"missing arch":         `{"Os":"linux"}`,
		"missing OS":           `{"Architecture":"arm64"}`,
		"wrong casing":         `{"OS":"linux","Architecture":"arm64"}`,
		"uppercase token":      `{"Os":"Linux","Architecture":"arm64"}`,
		"numeric token":        `{"Os":"linux","Architecture":64}`,
		"space in token":       `{"Os":"linux","Architecture":" arm64"}`,
		"long token":           `{"Os":"linux","Architecture":"` + strings.Repeat("a", 33) + `"}`,
		"null optional token":  `{"Os":"linux","Architecture":"arm64","Variant":null}`,
		"empty optional token": `{"Os":"linux","Architecture":"arm64","Variant":""}`,
		"malformed object":     valid[:len(valid)-1],
	}
	for name, input := range invalid {
		t.Run(name, func(t *testing.T) {
			if got, err := readOCIImagePlatform(strings.NewReader(input)); err == nil || got != (ociImagePlatform{}) {
				t.Fatalf("invalid input returned %+v, %v", got, err)
			}
		})
	}
	for _, r := range []io.Reader{nil, failingOCIPlatformReader{}} {
		if got, err := readOCIImagePlatform(r); err == nil || got != (ociImagePlatform{}) ||
			strings.Contains(err.Error(), "fixture sentinel") {
			t.Fatalf("unreadable input returned %+v, %v", got, err)
		}
	}
}

type failingOCIPlatformReader struct{}

func (failingOCIPlatformReader) Read([]byte) (int, error) {
	return 0, errors.New("fixture sentinel")
}
