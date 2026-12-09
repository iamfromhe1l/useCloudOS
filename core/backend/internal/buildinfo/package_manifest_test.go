package buildinfo

import (
	"errors"
	"io"
	"strings"
	"testing"
)

func TestParsePackageManifest(t *testing.T) {
	commit := strings.Repeat("a", 40)
	valid := `{"version":"1.0.0~rc.1","commit":"` + commit + `"}`
	for _, input := range []string{
		valid,
		"\r\n\t" + `{"commit":"` + commit + `","version":"1.0.0~rc.1"}` + " ",
		valid + strings.Repeat(" ", 512-len(valid)),
	} {
		got, err := ParsePackageManifest(strings.NewReader(input))
		if err != nil || got == nil || got.Version != "1.0.0~rc.1" || got.Commit != commit {
			t.Fatalf("ParsePackageManifest() = %#v, %v", got, err)
		}
	}
	for name, input := range map[string]string{
		"oversize":          valid + strings.Repeat(" ", 513-len(valid)),
		"truncated":         valid[:len(valid)-1],
		"two objects":       valid + " {}",
		"non-JSON space":    valid + "\u00a0",
		"missing":           `{"commit":"` + commit + `"}`,
		"duplicate":         `{"version":"2","version":"1","commit":"` + commit + `"}`,
		"escaped duplicate": `{"version":"2","versio\u006e":"1","commit":"` + commit + `"}`,
		"unknown":           `{"version":"2","commit":"` + commit + `","label":"placeholder"}`,
		"wrong casing":      strings.Replace(valid, "version", "Version", 1),
		"invalid commit":    strings.Replace(valid, commit, "unknown", 1),
		"invalid version":   strings.Replace(valid, "1.0.0~rc.1", "dev", 1),
		"null value":        strings.Replace(valid, `"1.0.0~rc.1"`, "null", 1),
		"number value":      strings.Replace(valid, `"1.0.0~rc.1"`, "1", 1),
		"array":             "[" + valid + "]",
		"empty":             "",
	} {
		t.Run(name, func(t *testing.T) {
			if got, err := ParsePackageManifest(strings.NewReader(input)); err == nil || got != nil {
				t.Fatalf("ParsePackageManifest() = %#v, %v; want nil identity and error", got, err)
			}
		})
	}
}

func TestParsePackageManifestBoundsAndRedacts(t *testing.T) {
	input := strings.NewReader(strings.Repeat(" ", 1024))
	if got, err := ParsePackageManifest(input); err == nil || got != nil || input.Len() != 1024-513 {
		t.Fatalf("bounded read = %#v, %v, %d unread", got, err, input.Len())
	}

	for _, r := range []io.Reader{unreadableManifest{}, nil} {
		got, err := ParsePackageManifest(r)
		if got != nil || err == nil || strings.Contains(err.Error(), "fixture-private-detail") {
			t.Fatalf("unreadable manifest = %#v, %v", got, err)
		}
	}
}

type unreadableManifest struct{}

func (unreadableManifest) Read([]byte) (int, error) {
	return 0, errors.New("fixture-private-detail")
}
