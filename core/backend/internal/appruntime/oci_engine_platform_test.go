package appruntime

import (
	"strings"
	"testing"
)

func TestReadOCIEnginePlatform(t *testing.T) {
	valid := `{"Os":"linux","Arch":"arm64","ApiVersion":"1.56","Variant":"do_not_infer"}`
	want := ociImagePlatform{OS: "linux", Architecture: "arm64"}
	for _, input := range []string{valid, valid + strings.Repeat(" ", ociEnginePlatformMaxBytes-len(valid))} {
		got, err := readOCIEnginePlatform(strings.NewReader(input))
		if err != nil || got != want {
			t.Fatalf("got %+v, %v; want %+v", got, err, want)
		}
	}
	for name, input := range map[string]string{
		"missing":            `{"ApiVersion":"1.56"}`,
		"wrong casing":       `{"os":"linux","Arch":"arm64"}`,
		"no alias inference": `{"Os":"linux","Architecture":"arm64"}`,
		"invalid token":      `{"Os":"linux","Arch":"ARM 64"}`,
		"null field":         `{"Os":"linux","Arch":null}`,
		"wrong type":         `{"Os":42,"Arch":"arm64"}`,
		"trailing value":     valid + " false",
		"oversize":           valid + strings.Repeat(" ", ociEnginePlatformMaxBytes-len(valid)+1),
		"malformed":          valid[:len(valid)-1],
	} {
		t.Run(name, func(t *testing.T) {
			if got, err := readOCIEnginePlatform(strings.NewReader(input)); err == nil || got != (ociImagePlatform{}) {
				t.Fatalf("invalid input returned %+v, %v", got, err)
			}
		})
	}
	if got, err := readOCIEnginePlatform(failingOCIPlatformReader{}); err == nil ||
		got != (ociImagePlatform{}) || strings.Contains(err.Error(), "fixture sentinel") {
		t.Fatalf("unexpected result on read failure %+v, %v", got, err)
	}
}
