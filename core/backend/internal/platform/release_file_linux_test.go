package platform

import (
	"os"
	"path/filepath"
	"testing"
)

func TestArchiveSnapshot(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "group-review")
	if err := os.Mkdir(dir, 0700); err != nil {
		t.Fatal(err)
	}
	const name = "demo@0.1.0.zip"
	file := filepath.Join(dir, name)
	write := func(path string) {
		t.Helper()
		if err := os.WriteFile(path, []byte("example"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write(file)
	_, same, ok := readReviewArchive(root, name)
	if !ok || !same() {
		t.Fatal("initial identity")
	}
	write(file + ".new")
	if err := os.Rename(file+".new", file); err != nil {
		t.Fatal(err)
	}
	if same() {
		t.Fatal("replacement with equal bytes accepted")
	}
	_, same, ok = readReviewArchive(root, name)
	if !ok {
		t.Fatal("new snapshot")
	}
	if err := os.Truncate(file, 1); err != nil {
		t.Fatal(err)
	}
	if same() {
		t.Fatal("in-place change accepted")
	}
	if err := os.Symlink(root, root+"-alias"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.Remove(root + "-alias") })
	if _, _, ok := readReviewArchive(root+"-alias", name); ok {
		t.Fatal("linked catalog")
	}
}
