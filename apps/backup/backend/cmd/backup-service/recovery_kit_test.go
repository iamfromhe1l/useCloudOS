//go:build linux

package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRecoveryKitExportsOnlySelectedPlanMetadata(t *testing.T) {
	s := newFixture(t)
	handler := s.handler()
	id := strings.Repeat("a", 64)
	if got := serveBackup(handler, "GET", "/recovery-kit?snapshot="+id, ""); got.Code != http.StatusNotFound {
		t.Fatalf("empty plan: %d", got.Code)
	}
	if got := serveBackup(handler, "GET", "/recovery-kit?snapshot=%24%28id%29", ""); got.Code != http.StatusBadRequest {
		t.Fatalf("unsafe snapshot: %d", got.Code)
	}
}

func TestRecoveryExportsNeverSwitchFormat(t *testing.T) {
	s := newFixture(t)
	handler := s.handler()
	fakePassword := "test-plan-password"
	if err := os.WriteFile(filepath.Join(s.data, "recovery"), []byte(fakePassword), 0600); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{
		"/recovery-kit",
		"/recovery?snapshot=" + strings.Repeat("a", 64),
	} {
		got := serveBackup(handler, "GET", path, "")
		if got.Code != http.StatusBadRequest || strings.Contains(got.Body.String(), fakePassword) {
			t.Fatalf("unexpected recovery response status: %d", got.Code)
		}
	}
	got := serveBackup(handler, "GET", "/recovery", "")
	if got.Code != http.StatusOK || got.Body.String() != fakePassword {
		t.Fatalf("legacy password export status: %d", got.Code)
	}
}

func TestRecoveryKitRunsWithoutCore(t *testing.T) {
	for _, folder := range []bool{false, true} {
		kind, source := "file", "source.txt"
		if folder {
			kind, source = directorySource, "source-folder"
		}
		t.Run(kind, func(t *testing.T) {
			s := newFixture(t)
			if s.engine == "" {
				t.Skip("set USECLOUD_TEST_RESTIC to a verified Restic binary")
			}
			contents := "outside useCloudOS"
			sourcePath := filepath.Join(s.root, source)
			if folder {
				if err := os.MkdirAll(filepath.Join(sourcePath, "empty"), 0700); err != nil {
					t.Fatal(err)
				}
				sourcePath = filepath.Join(sourcePath, "file.txt")
			}
			if err := os.WriteFile(sourcePath, []byte(contents), 0600); err != nil {
				t.Fatal(err)
			}
			registry, err := loadPlans(s)
			if err != nil {
				t.Fatal(err)
			}
			handler := registry.handler()
			plan := createTestPlan(t, handler, `{"name":"Private $(touch unexpected)","source":"`+source+`","sourceKind":"`+kind+`"}`)
			other := createTestPlan(t, handler, `{"source":"`+source+`","sourceKind":"`+kind+`"}`)
			snapshot := waitForSnapshot(t, handler, plan)
			path := "/recovery-kit?snapshot=" + snapshot + "&plan="
			if got := serveBackup(handler, "GET", path+other, ""); got.Code != http.StatusNotFound {
				t.Fatalf("cross-plan kit: %d", got.Code)
			}
			res := serveBackup(handler, "GET", path+plan, "")
			password := serveBackup(handler, "GET", "/recovery?plan="+plan, "")
			guide := res.Body.String()
			if res.Code != http.StatusOK || password.Code != http.StatusOK || password.Body.Len() == 0 ||
				!strings.Contains(res.Header().Get("Content-Disposition"), ".md") ||
				!strings.Contains(guide, snapshot) || strings.Contains(guide, strings.TrimSpace(password.Body.String())) ||
				strings.Contains(guide, s.root) || strings.Contains(guide, s.data) || strings.Contains(guide, "Private") ||
				strings.Contains(guide, source) {
				t.Fatalf("unexpected recovery export: statuses %d / %d", res.Code, password.Code)
			}

			// Execute the precise block from the exported guide in a clean
			// directory containing only a repository copy and separate key.
			_, block, found := strings.Cut(guide, "```sh\n")
			block, _, closed := strings.Cut(block, "\n```")
			if !found || !closed {
				t.Fatal("missing shell instructions")
			}
			work := t.TempDir()
			repository := filepath.Join(registry.plans[plan].data, "repository")
			if err := os.CopyFS(filepath.Join(work, "repository"), os.DirFS(repository)); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(work, "recovery-password.txt"), password.Body.Bytes(), 0600); err != nil {
				t.Fatal(err)
			}
			bin := t.TempDir()
			if err := os.Symlink(s.engine, filepath.Join(bin, "restic")); err != nil {
				t.Fatal(err)
			}
			for i := 0; i < 2; i++ {
				cmd := exec.Command("/bin/sh", "-c", block)
				cmd.Dir, cmd.Env = work, []string{"PATH=" + bin + ":/usr/bin:/bin", "HOME=" + work}
				if output, err := cmd.CombinedOutput(); err != nil {
					t.Fatalf("offline recovery: %s (%v)", output, err)
				}
			}
			items, err := filepath.Glob(filepath.Join(work, "usecloud-recovery.*"))
			if err != nil || len(items) != 2 {
				t.Fatalf("expected fresh output for each run: %v (%v)", items, err)
			}
			for _, item := range items {
				file := filepath.Join(item, "restored-file")
				if folder {
					file = filepath.Join(item, "folder", "file.txt")
					if dir, err := os.Stat(filepath.Join(item, "folder", "empty")); err != nil || !dir.IsDir() {
						t.Fatal("empty folder was not restored")
					}
				}
				if data, err := os.ReadFile(file); err != nil || string(data) != contents {
					t.Fatalf("restored data mismatch: %v", err)
				}
			}
		})
	}
}

func TestRecoveryKitRestoresIntactSnapshotInPartiallyUnavailableCopy(t *testing.T) {
	s := newFixture(t)
	if s.engine == "" {
		t.Skip("set USECLOUD_TEST_RESTIC to a verified Restic binary")
	}
	work := t.TempDir()
	password := filepath.Join(work, "recovery-password.txt")
	if err := os.WriteFile(password, []byte("synthetic-test-password"), 0600); err != nil {
		t.Fatal(err)
	}
	bin := t.TempDir()
	if err := os.Symlink(s.engine, filepath.Join(bin, "restic")); err != nil {
		t.Fatal(err)
	}
	env := []string{"PATH=" + bin + ":/usr/bin:/bin", "HOME=" + work}
	restic := func(input string, subcommand ...string) ([]byte, error) {
		t.Helper()
		args := append([]string{"--no-cache", "-r", "./repository", "--password-file", password}, subcommand...)
		cmd := exec.Command(s.engine, args...)
		cmd.Dir, cmd.Env, cmd.Stdin = work, env, strings.NewReader(input)
		return cmd.CombinedOutput()
	}
	packs := func() []string {
		t.Helper()
		p, err := filepath.Glob(filepath.Join(work, "repository", "data", "*", "*"))
		if err != nil || len(p) == 0 {
			t.Fatalf("expected data packs: %v", err)
		}
		return p
	}
	run := func(input string, args ...string) []byte {
		t.Helper()
		out, err := restic(input, args...)
		if err != nil {
			t.Fatalf("prepare test repository: %s (%v)", out, err)
		}
		return out
	}
	run("", "init")
	firstContents := "intact snapshot fixture"
	run(firstContents, "backup", "--stdin", "--stdin-filename", "protected-file")
	var snapshots []struct{ ID string }
	if err := json.Unmarshal(run("", "snapshots", "--json"), &snapshots); err != nil ||
		len(snapshots) != 1 || len(snapshots[0].ID) != 64 {
		t.Fatalf("expected exactly one initial snapshot: %v", err)
	}
	original := make(map[string]bool)
	for _, name := range packs() {
		original[name] = true
	}
	run("different data for the second snapshot", "backup", "--stdin", "--stdin-filename", "protected-file")
	missing := 0
	for _, name := range packs() {
		if !original[name] {
			if err := os.Remove(name); err != nil {
				t.Fatal(err)
			}
			missing++
		}
	}
	if missing == 0 {
		t.Fatal("expected packs used only by the second snapshot")
	}
	if _, err := restic("", "check", "--read-data"); err == nil {
		t.Fatal("fixture should fail a full repository check")
	}

	var out bytes.Buffer
	writeRecoveryKit(&out, snapshots[0].ID, kitEvidence{saved: time.Unix(1, 0), exported: time.Unix(2, 0)})
	_, block, found := strings.Cut(out.String(), "```sh\n")
	block, _, closed := strings.Cut(block, "\n```")
	if !found || !closed {
		t.Fatal("missing recovery block")
	}
	cmd := exec.Command("/bin/sh", "-c", block)
	cmd.Dir, cmd.Env = work, env
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("selected snapshot recovery: %s (%v)", output, err)
	}
	files, err := filepath.Glob(filepath.Join(work, "usecloud-recovery.*", "restored-file"))
	if err != nil || len(files) != 1 {
		t.Fatalf("expected a single restored file: %v", err)
	}
	if data, err := os.ReadFile(files[0]); err != nil || string(data) != firstContents {
		t.Fatalf("unexpected restored bytes: %v", err)
	}
}
