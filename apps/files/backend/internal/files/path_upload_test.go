package files

import "testing"

func TestValidatePathUploadSegments(t *testing.T) {
	cases := []struct {
		name      string
		value     string
		allowRoot bool
		want      error
	}{
		{name: "reserved .upload- file rejected", value: ".upload-abc", allowRoot: true, want: ErrPath},
		{name: "reserved .upload- directory rejected", value: ".upload-staging", allowRoot: true, want: ErrPath},
		{name: "reserved .upload- nested segment rejected", value: "docs/.upload-2024/file.txt", allowRoot: true, want: ErrPath},
		{name: "reserved .upload- nested directory rejected", value: ".upload-inbox/nested/deep.txt", allowRoot: true, want: ErrPath},
		{name: "reserved .upload- as final segment rejected", value: "backup/.upload-", allowRoot: true, want: ErrPath},
		{name: "reserved .upload- rejected without allowRoot", value: ".upload-abc", want: ErrPath},
		{name: ".upload without dash accepted", value: ".upload", allowRoot: true},
		{name: ".upload nested accepted", value: "notes/.upload", allowRoot: true},
		{name: "regular hidden file accepted", value: ".notes", allowRoot: true},
		{name: "regular hidden nested accepted", value: "archive/.notes/todo.md", allowRoot: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := ValidatePath(tc.value, tc.allowRoot); got != tc.want {
				t.Errorf("ValidatePath(%q, allowRoot=%t) = %v; want %v", tc.value, tc.allowRoot, got, tc.want)
			}
		})
	}
}
