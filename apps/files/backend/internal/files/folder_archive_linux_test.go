package files

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"
	"hash/crc32"
	"io"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/unix"
)

const folderPayload = `{"folder":{"path":"parent/set","hidden":false}}`
const readShared = "storage.shared.read"

func requestFolder(t *testing.T, s *Service, ctx context.Context, body, grant string, status int) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequestWithContext(ctx, "POST", "/archive", strings.NewReader(body))
	r.Header.Set("X-Usecloud-User", "reader")
	r.Header.Set("X-Usecloud-Permissions", grant)
	w := httptest.NewRecorder()
	s.Handler().ServeHTTP(w, r)
	if w.Code != status {
		t.Fatalf("%q: got %d want %d", body, w.Code, status)
	}
	if status != 200 {
		for _, key := range []string{"Content-Disposition", "X-Archive-CRC32", "X-Archive-Files", "X-Archive-Folders", "X-Archive-Bytes"} {
			if w.Header().Get(key) != "" {
				t.Fatal(key)
			}
		}
		if bytes.HasPrefix(w.Body.Bytes(), []byte("PK")) {
			t.Fatal("partial ZIP")
		}
	}
	return w
}

func folderFixture(t *testing.T) (*Service, string) {
	t.Helper()
	s, root := service(t)
	s.Writable = false
	dir := root + "/parent/set"
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	return s, dir
}

func TestFolderArchiveReadOnly(t *testing.T) {
	s, dir := folderFixture(t)
	check := func(hidden bool, want map[string]string) {
		t.Helper()
		body := strings.Replace(folderPayload, "false", fmt.Sprint(hidden), 1)
		w := requestFolder(t, s, t.Context(), body, readShared, 200)
		z, err := zip.NewReader(bytes.NewReader(w.Body.Bytes()), int64(w.Body.Len()))
		if err != nil {
			t.Fatal(err)
		}
		files, folders, total := 0, 0, 0
		for _, entry := range z.File {
			data, ok := want[entry.Name]
			if !ok || entry.Method != zip.Store {
				t.Fatal(entry.Name)
			}
			delete(want, entry.Name)
			if entry.FileInfo().IsDir() {
				folders++
			} else {
				files++
			}
			f, err := entry.Open()
			if err != nil {
				t.Fatal(err)
			}
			got, err := io.ReadAll(f)
			f.Close()
			if err != nil || string(got) != data {
				t.Fatal(entry.Name, err)
			}
			total += len(got)
		}
		if len(want) != 0 {
			t.Fatal(want)
		}
		for key, value := range map[string]any{"Content-Type": "application/zip", "Content-Disposition": `attachment; filename="folder.zip"`, "X-Archive-Files": files, "X-Archive-Folders": folders - 1, "X-Archive-Bytes": total, "X-Archive-CRC32": crc32.ChecksumIEEE(w.Body.Bytes()), "Content-Length": w.Body.Len(), "Cache-Control": "no-store"} {
			if w.Header().Get(key) != fmt.Sprint(value) {
				t.Fatal(key, w.Header())
			}
		}
	}
	check(false, map[string]string{"set/": ""})
	for _, name := range []string{"A", "B", "empty"} {
		if err := os.Mkdir(dir+"/"+name, 0700); err != nil {
			t.Fatal(err)
		}
	}
	for name, data := range map[string]string{"A/чек.pdf": "a", "B/чек.pdf": "\x00\xff", ".hidden": "secret", ".upload-tmp": "unfinished", "zero": ""} {
		if err := os.WriteFile(dir+"/"+name, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Link(dir+"/A/чек.pdf", dir+"/alias"); err != nil {
		t.Fatal(err)
	}
	before, err := os.Stat(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, hidden := range []bool{false, true} {
		want := map[string]string{"set/": "", "set/A/": "", "set/B/": "", "set/empty/": "", "set/A/чек.pdf": "a", "set/B/чек.pdf": "\x00\xff", "set/alias": "a", "set/zero": ""}
		if hidden {
			want["set/.hidden"] = "secret"
		}
		check(hidden, want)
	}
	after, err := os.Stat(dir)
	if err != nil || !before.ModTime().Equal(after.ModTime()) {
		t.Fatal("directory modified")
	}
}

func TestFolderArchiveEnvelope(t *testing.T) {
	s, _ := folderFixture(t)
	for _, body := range []string{
		`{"folder":null}`, `{"folder":{"path":"parent/set"}}`, `{"folder":{"path":"parent/set","hidden":null}}`,
		`{"folder":{"path":"parent/set","hidden":false,"Hidden":true}}`,
		`{"folder":{"path":"parent/set","hidden":false,"hidden":true}}`,
		`{"folder":{"path":"parent/set","hidden":false,"extra":true}}`,
		`{"folder":null,"folder":{"path":"parent/set","hidden":false}}`,
		`{"files":null,"folder":{"path":"parent/set","hidden":false}}`, folderPayload + "{}",
	} {
		requestFolder(t, s, t.Context(), body, readShared, 400)
	}
	for _, path := range []string{"", "/abs", "a/../b", ".hidden/set", "x/.upload-tmp", `a\\b`, `\ud800`, string([]byte{0xff})} {
		requestFolder(t, s, t.Context(), strings.Replace(folderPayload, "parent/set", path, 1), readShared, 400)
	}
	requestFolder(t, s, t.Context(), folderPayload, "storage.shared.write,files.family", 403)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	requestFolder(t, s, ctx, folderPayload, readShared, 408)
	ctx, stop := context.WithDeadline(t.Context(), time.Now().Add(-time.Second))
	defer stop()
	requestFolder(t, s, ctx, folderPayload, readShared, 504)
	s.archiveSlot <- struct{}{}
	requestFolder(t, s, t.Context(), folderPayload, readShared, 429)
	<-s.archiveSlot
	requestFolder(t, s, t.Context(), folderPayload, readShared, 200)
}

func TestFolderArchiveUnsupported(t *testing.T) {
	for _, names := range [][]string{{"x", "X"}, {"é", "e\u0301"}, {"ß", "SS"}, {"NUL.txt"}, {"conout$.txt"}, {"COM¹.bin"}, {"bad."}, {"x\\y"}, {"a:b"}, {string([]byte{0xff})}, {"link"}, {"fifo"}} {
		t.Run(names[0], func(t *testing.T) {
			s, dir := folderFixture(t)
			for _, name := range names {
				var err error
				switch name {
				case "link":
					err = os.Symlink(t.TempDir(), dir+"/link")
				case "fifo":
					err = unix.Mkfifo(dir+"/fifo", 0600)
				default:
					err = os.WriteFile(dir+"/"+name, nil, 0600)
				}
				if err != nil {
					t.Fatal(err)
				}
			}
			w := requestFolder(t, s, t.Context(), folderPayload, readShared, 422)
			if !strings.Contains(w.Body.String(), "ARCHIVE_UNSAFE") {
				t.Fatal(w.Body.String())
			}
		})
	}
}

func TestFolderArchiveLimits(t *testing.T) {
	s, dir := folderFixture(t)
	f, err := os.Create(dir + "/big")
	if err != nil {
		t.Fatal(err)
	}
	if err := f.Truncate(archiveLimit + 1); err != nil {
		t.Fatal(err)
	}
	f.Close()
	requestFolder(t, s, t.Context(), folderPayload, readShared, 413)
	if err := os.Truncate(dir+"/big", 0); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(dir+strings.Repeat("/x", usageDepth+1), 0700); err != nil {
		t.Fatal(err)
	}
	requestFolder(t, s, t.Context(), folderPayload, readShared, 413)
	scan := usageScan{stamps: []usageStamp{{name: "set", directory: true}}}
	scan.Bytes = archiveLimit
	for i := range folderEntries {
		scan.stamps = append(scan.stamps, usageStamp{name: fmt.Sprintf("set/%d", i)})
	}
	if _, _, err := folderNames(&scan); err != nil {
		t.Fatal(err)
	}
	scan.stamps = append(scan.stamps, usageStamp{name: "set/extra"})
	if _, _, err := folderNames(&scan); err != unix.EFBIG {
		t.Fatal(err)
	}
	scan.stamps = scan.stamps[:folderEntries+1]
	for i := 1; i < len(scan.stamps); i++ {
		scan.stamps[i].name = "set/" + strings.Repeat(strings.Repeat("a", 180)+"/", 3) + fmt.Sprint(i)
	}
	if _, _, err := folderNames(&scan); err != unix.EFBIG {
		t.Fatal(err)
	}
}

func TestFolderArchiveRevalidatesTree(t *testing.T) {
	for _, change := range []string{"root", "same size", "size", "replacement", "addition", "device", "mtime"} {
		t.Run(change, func(t *testing.T) {
			s, dir := folderFixture(t)
			file := dir + "/item"
			if err := os.WriteFile(file, []byte("abc"), 0600); err != nil {
				t.Fatal(err)
			}
			past := time.Unix(1000000000, 0)
			if err := os.Chtimes(file, past, past); err != nil {
				t.Fatal(err)
			}
			d, err := s.open("parent/set", unix.O_RDONLY|unix.O_DIRECTORY, 0)
			if err != nil {
				t.Fatal(err)
			}
			scan := usageScan{svc: s, left: 10, pathBudget: 1024}
			if reason := scan.walk(t.Context(), d, "parent/set", 0); reason != "" {
				t.Fatal(reason)
			}
			d.Close()
			switch change {
			case "root":
				err = os.Rename(dir, dir+"-old")
				if err == nil {
					err = os.Mkdir(dir, 0700)
				}
				if err == nil {
					err = os.Link(dir+"-old/item", file)
				}
			case "same size":
				err = os.WriteFile(file, []byte("xyz"), 0600)
			case "size":
				err = os.Truncate(file, 1)
			case "replacement":
				err = os.Rename(file, file+"-old")
				if err == nil {
					err = os.WriteFile(file, []byte("abc"), 0600)
				}
			case "addition":
				err = os.Mkdir(dir+"/added", 0700)
			case "device":
				scan.stamps[1].dev++
			case "mtime":
				scan.stamps[1].modified.Nsec++
			}
			if err != nil {
				t.Fatal(err)
			}
			if out, totals, err := encodeFolder(t.Context(), &scan, reopenPinned); err != errChanged || out != nil || totals != nil {
				t.Fatalf("accepted change %v", err)
			}
		})
	}
}

// Replace the source after the O_PATH identity check. Watching the
// replacement catches even a transient open followed by a stat rejection.
func TestFolderArchivePinnedReopen(t *testing.T) {
	for _, kind := range []string{"regular", "fifo", "symlink", "no procfs", "cancel"} {
		t.Run(kind, func(t *testing.T) {
			s, dir := folderFixture(t)
			name := dir + "/item"
			if err := os.WriteFile(name, []byte("original"), 0600); err != nil {
				t.Fatal(err)
			}
			d, err := s.open("parent/set", unix.O_RDONLY|unix.O_DIRECTORY, 0)
			if err != nil {
				t.Fatal(err)
			}
			scan := usageScan{svc: s, left: 10, pathBudget: 1024}
			if reason := scan.walk(t.Context(), d, "parent/set", 0); reason != "" {
				t.Fatal(reason)
			}
			d.Close()
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			var held *os.File
			reopen := func(ctx context.Context, probe *os.File) (*os.File, error) {
				held = probe
				switch kind {
				case "cancel":
					cancel()
					return reopenPinned(ctx, probe)
				case "no procfs":
					return reopenAtProc(ctx, int(s.root.Fd()), probe)
				}
				if err := os.Rename(name, dir+"/old"); err != nil {
					t.Fatal(err)
				}
				switch kind {
				case "regular":
					err = os.WriteFile(name, []byte("replaced"), 0600)
				case "fifo":
					err = unix.Mkfifo(name, 0600)
				case "symlink":
					target := dir + "/target"
					if err := os.WriteFile(target, []byte("replaced"), 0600); err != nil {
						t.Fatal(err)
					}
					err = os.Symlink(target, name)
				}
				if err != nil {
					t.Fatal(err)
				}
				watch, err := unix.InotifyInit1(unix.IN_NONBLOCK | unix.IN_CLOEXEC)
				if err != nil {
					t.Fatal(err)
				}
				defer unix.Close(watch)
				if _, err := unix.InotifyAddWatch(watch, name, unix.IN_OPEN|unix.IN_ACCESS); err != nil {
					t.Fatal(err)
				}
				f, err := reopenPinned(ctx, probe)
				if err != nil {
					t.Fatal(err)
				}
				before, err := probe.Stat()
				if err != nil {
					t.Fatal(err)
				}
				after, err := f.Stat()
				if err != nil || !os.SameFile(before, after) {
					t.Fatal("wrong inode reopened", err)
				}
				buf := make([]byte, 4096)
				if n, err := unix.Read(watch, buf); err != unix.EAGAIN || n > 0 {
					t.Fatalf("replacement opened: %d %v", n, err)
				}
				return f, nil
			}
			out, totals, err := encodeFolder(ctx, &scan, reopen)
			want := errChanged
			if kind == "no procfs" || kind == "cancel" {
				want = errUnsafe
			}
			if held == nil || err != want || out != nil || totals != nil {
				t.Fatalf("incomplete archive escaped: %v", err)
			}
			if _, err := held.Stat(); err == nil {
				t.Fatal("probe leaked")
			}
			// A stale os.File must never address a recycled numeric descriptor.
			if err := os.WriteFile(dir+"/recycled", []byte("other"), 0600); err != nil {
				t.Fatal(err)
			}
			replacement, err := s.open("parent/set/recycled", unix.O_PATH, 0)
			if err != nil {
				t.Fatal(err)
			}
			defer replacement.Close()
			if f, err := reopenPinned(t.Context(), held); err == nil || f != nil {
				t.Fatal("closed descriptor accepted")
			}
		})
	}
}
