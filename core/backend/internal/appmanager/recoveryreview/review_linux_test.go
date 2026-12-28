//go:build linux

package recoveryreview

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/unix"
	g "usecloudos/backend/internal/manifest/groupcandidate"
	"usecloudos/backend/internal/registry"
)

type fixture struct {
	Review
	denied bool
	calls  int
	onRead func(int)
}

func (f *fixture) Current(_ context.Context, _ g.Instance) (Review, bool) {
	f.calls++
	if f.onRead != nil {
		f.onRead(f.calls)
	}
	return f.Review, !f.denied
}
func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
func (f *fixture) bind(t *testing.T) {
	plan, err := f.Candidate.PlanServiceData(f.Instance, f.Requirements, f.Areas)
	must(t, err)
	f.Retained, err = plan.CheckPlacement(f.Roots, f.Rows)
	must(t, err)
}
func setup(t *testing.T) *fixture {
	raw, err := os.ReadFile("../groupreview/testdata/jellyfin.yaml")
	must(t, err)
	c, err := g.ParseGroupCandidate(raw)
	must(t, err)
	i := g.Instance{App: c.Metadata.ID, Version: c.Metadata.Version, Generation: [16]byte{1}, Digest: strings.Repeat("a", 64)}
	row := registry.Application{DataPath: "/fixture/apps/" + i.App, Digest: i.Digest, UpdatedAt: time.Unix(123, 0), Grants: []string{"storage.app-data"}}
	row.Manifest.Metadata = c.Metadata
	row.Manifest.Permissions = c.Permissions
	row.Manifest.Runtime.Type = g.GroupCandidateType
	scratch, err := os.Open(t.TempDir())
	must(t, err)
	t.Cleanup(func() { scratch.Close() })
	f := &fixture{Review: Review{Scratch: scratch, Candidate: c, Instance: i, Revision: row.Snapshot(), Rows: []registry.Application{row}, Roots: g.DataRoots{AppData: "/fixture/apps", Shared: "/fixture/shared", Family: "/fixture/family", Local: true}}}
	for j, role := range []g.DataRole{g.Config, g.Media, g.Cache} {
		access := g.ReadWrite
		if role == g.Media {
			access = g.ReadOnly
		}
		f.Requirements = append(f.Requirements, g.DataRequirement{Service: "jellyfin", Role: role, Target: "/" + string(role), Access: access})
		f.Areas = append(f.Areas, g.ServiceArea{App: i.App, Generation: i.Generation, Service: "jellyfin", Role: role, Source: g.AreaID{1, byte(j + 1)}})
	}
	f.bind(t)
	return f
}
func (f *fixture) path(root string, j int) string {
	return filepath.Join(f.Scratch.Name(), root, areaName(f.Areas[j]), "nested", "sample")
}
func create(t *testing.T, path string, r io.Reader) {
	t.Helper()
	must(t, os.MkdirAll(filepath.Dir(path), 0700))
	out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	must(t, err)
	_, err = io.Copy(out, r)
	must(t, err)
	must(t, out.Close())
}
func (f *fixture) capture(t *testing.T) Manifest {
	for j, content := range []string{"config", strings.Repeat("\x00\xff", 40000)} {
		create(t, f.path("source", j), strings.NewReader(content))
	}
	m, err := Capture(t.Context(), f, f.Instance, f.Revision)
	must(t, err)
	return m
}
func (f *fixture) restore(t *testing.T) {
	for j := range 2 {
		in, err := os.Open(f.path("source", j))
		must(t, err)
		create(t, f.path("restored", j), in)
		must(t, in.Close())
	}
}
func reject(t *testing.T, ctx context.Context, m Manifest) {
	t.Helper()
	if got, err := m.Verify(ctx); err != ErrUnconfirmed || got != (Coverage{}) {
		t.Fatal("unconfirmed copy received credit")
	}
}

func TestSeparateCopy(t *testing.T) {
	f := setup(t)
	m := f.capture(t)
	reject(t, t.Context(), m)
	f.restore(t)
	got, err := m.Verify(t.Context())
	must(t, err)
	if got != (Coverage{Config: 1, Media: 1, Files: 2, Bytes: 80006}) {
		t.Fatal(got)
	}
	raw, err := json.Marshal([]any{m, f.Review})
	must(t, err)
	if string(raw) != "[{},{}]" || fmt.Sprintf("%#v", m) != "[offline recovery manifest]" {
		t.Fatal("private details")
	}
	content, err := os.ReadFile(f.path("source", 0))
	must(t, err)
	if string(content) != "config" {
		t.Fatal("source changed")
	}
}

func TestAuthority(t *testing.T) {
	for name, edit := range map[string]func(*fixture){
		"denied":     func(f *fixture) { f.denied = true },
		"publisher":  func(f *fixture) { f.Rows[0].PublisherRevoked = true },
		"grant":      func(f *fixture) { f.Rows[0].Grants = nil },
		"version":    func(f *fixture) { f.Instance.Version = "0.0.2" },
		"foreign":    func(f *fixture) { f.Instance.App = "jellyfin-b" },
		"generation": func(f *fixture) { f.Instance.Generation[0]++ },
		"stale":      func(f *fixture) { f.Rows[0].UpdatedAt = time.Unix(124, 0) },
		"duplicate":  func(f *fixture) { f.Areas[1].Source = f.Areas[0].Source },
		"remap":      func(f *fixture) { f.Areas[1].Source[0]++ },
		"omission":   func(f *fixture) { f.Areas = f.Areas[:1]; f.Requirements = f.Requirements[:1] },
		"root":       func(f *fixture) { f.Roots.Shared = f.Rows[0].DataPath },
	} {
		t.Run(name, func(t *testing.T) {
			f := setup(t)
			m := f.capture(t)
			f.restore(t)
			edit(f)
			reject(t, t.Context(), m)
		})
	}
	f := setup(t)
	if _, err := Capture(t.Context(), f, f.Instance, "stale"); err != ErrUnconfirmed {
		t.Fatal("stale pin")
	}
	f.Areas = f.Areas[2:]
	f.Requirements = f.Requirements[2:]
	f.bind(t)
	create(t, f.path("source", 0), strings.NewReader("cache"))
	if _, err := Capture(t.Context(), f, f.Instance, f.Revision); err != ErrUnconfirmed {
		t.Fatal("cache-only")
	}
}

func TestDuringVerification(t *testing.T) {
	for _, cancelled := range []bool{false, true} {
		f := setup(t)
		m := f.capture(t)
		f.restore(t)
		ctx, cancel := context.WithCancel(t.Context())
		f.calls = 0
		f.onRead = func(n int) {
			if n == 4 {
				if cancelled {
					cancel()
				} else {
					f.Rows[0].UpdatedAt = time.Unix(125, 0)
					f.Revision = f.Rows[0].Snapshot()
				}
			}
		}
		reject(t, ctx, m)
		cancel()
		if f.calls != 4 {
			t.Fatal("final review missing")
		}
	}
}

func TestIncompleteOrAliased(t *testing.T) {
	for name, edit := range map[string]func(*testing.T, *fixture){
		"missing area": func(t *testing.T, f *fixture) { create(t, f.path("restored", 0), strings.NewReader("config")) },
		"same size": func(t *testing.T, f *fixture) {
			create(t, f.path("restored", 0), strings.NewReader("config"))
			create(t, f.path("restored", 1), strings.NewReader(strings.Repeat("x", 80000)))
		},
		"truncated": func(t *testing.T, f *fixture) {
			create(t, f.path("restored", 0), strings.NewReader("config"))
			create(t, f.path("restored", 1), strings.NewReader("x"))
		},
		"extra": func(t *testing.T, f *fixture) {
			f.restore(t)
			create(t, f.path("restored", 1)+".extra", strings.NewReader("x"))
		},
		"alias": func(t *testing.T, f *fixture) {
			must(t, os.Symlink("source", filepath.Join(f.Scratch.Name(), "restored")))
		},
		"hard link": func(t *testing.T, f *fixture) {
			for j := range 2 {
				dst := f.path("restored", j)
				must(t, os.MkdirAll(filepath.Dir(dst), 0700))
				must(t, os.Link(f.path("source", j), dst))
			}
		},
		"link escape": func(t *testing.T, f *fixture) {
			f.restore(t)
			must(t, os.Symlink("../../../../", f.path("restored", 0)+".escape"))
		},
		"fifo": func(t *testing.T, f *fixture) {
			f.restore(t)
			must(t, unix.Mkfifo(f.path("restored", 0)+".fifo", 0600))
		},
	} {
		t.Run(name, func(t *testing.T) { f := setup(t); m := f.capture(t); edit(t, f); reject(t, t.Context(), m) })
	}
}

func TestManifestLimits(t *testing.T) {
	for _, name := range []string{"entries", "file", "total", "depth", "path", "symlink", "backslash", "cache substituted"} {
		t.Run(name, func(t *testing.T) {
			f := setup(t)
			location := f.path("source", 0)
			create(t, location, strings.NewReader("valid"))
			create(t, f.path("source", 1), strings.NewReader("valid"))
			sparse := func(path string, size int64) {
				out, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
				must(t, err)
				_, err = out.Seek(size-1, io.SeekStart)
				must(t, err)
				_, err = out.Write([]byte{1})
				must(t, err)
				must(t, out.Close())
			}
			switch name {
			case "entries":
				for j := range maxEntries {
					create(t, fmt.Sprintf("%s%d", location, j), strings.NewReader(""))
				}
			case "file":
				sparse(location+"big", maxFile+1)
			case "total":
				for j := range maxTotal / maxFile {
					sparse(fmt.Sprintf("%s%d", location, j), maxFile)
				}
			case "depth":
				create(t, location+strings.Repeat("-dir/", maxDepth)+"deep", strings.NewReader("x"))
			case "path":
				create(t, location+strings.Repeat(strings.Repeat("x", 170)+"/", 3)+"x", strings.NewReader("x"))
			case "symlink":
				must(t, os.Symlink("sample", location+"-alias"))
			case "backslash":
				create(t, location+"\\other", strings.NewReader("x"))
			case "cache substituted":
				create(t, f.path("source", 2), strings.NewReader("cache"))
			}
			if _, err := Capture(t.Context(), f, f.Instance, f.Revision); err != ErrUnconfirmed {
				t.Fatal("invalid manifest accepted")
			}
		})
	}
}

func TestCapturePinsAndCancellation(t *testing.T) {
	f := setup(t)
	m := f.capture(t)
	f.restore(t)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	reject(t, ctx, m)
	reject(t, t.Context(), Manifest{})
	f.Scratch = setup(t).Scratch
	reject(t, t.Context(), m)
}

func TestDataArea(t *testing.T) {
	f := setup(t)
	f.Areas[1].Role = g.Data
	f.Requirements[1] = g.DataRequirement{Service: "jellyfin", Role: g.Data, Target: "/data", Access: g.ReadWrite}
	f.bind(t)
	m := f.capture(t)
	f.restore(t)
	got, err := m.Verify(t.Context())
	must(t, err)
	if got.Data != 1 || got.Media != 0 || got.Config != 1 {
		t.Fatal("durable role confusion")
	}
}
