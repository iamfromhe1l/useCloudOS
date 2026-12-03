package files

import (
	"strings"
	"testing"
)

func FuzzValidatePath(f *testing.F) {
	for _, seed := range []string{"", "a", "../../etc/passwd", "%2fetc", "🌿/file"} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, value string) {
		if ValidatePath(value, false) == nil && (value == "" || value == "." || value == "..") {
			t.Fatal("unsafe root accepted")
		}
	})
}

func TestValidatePathNameLimits(t *testing.T) {
	cases := []struct {
		name      string
		value     string
		allowRoot bool
		want      error
	}{
		{name: "Unicode file", value: "Архив/Весна_🌿.txt"},
		{name: "255 byte file name", value: "folder/" + strings.Repeat("a", 255)},
		{name: "256 byte file name", value: "folder/" + strings.Repeat("a", 256), want: ErrPath},
		{name: "255 byte Unicode file name", value: "folder/" + strings.Repeat("я", 127) + "a"},
		{name: "256 byte Unicode file name", value: "folder/" + strings.Repeat("я", 128), want: ErrPath},
		{name: "root permitted", allowRoot: true},
		{name: "root disallowed", want: ErrPath},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := ValidatePath(tc.value, tc.allowRoot); got != tc.want {
				t.Errorf("ValidatePath(%d bytes, allowRoot=%t) = %v; want %v", len(tc.value), tc.allowRoot, got, tc.want)
			}
		})
	}
}
