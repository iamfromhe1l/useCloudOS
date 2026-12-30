//go:build linux

package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/unix"
	"usecloudos/backend/internal/apppackage/upstreamlock"
	"usecloudos/backend/internal/supplychain"
)

// Independent commitments for the existing synthetic Store adapter fixtures.
const (
	sbomPin = "sha256:55913d370877479fa9c0c7be6b04f223abf26475975babbe6ef363a8755eda88"
	scanPin = "sha256:713bf6eb8fb16b35d0f92db5f59cb3482c6ede82e83a45d78a945a3828f83e7c"
)

func reports(t *testing.T) (upstreamlock.ImageSubject, []byte, []byte) {
	t.Helper()
	id, ok := upstreamlock.CandidateImage("syncthing", "main")
	if !ok {
		t.Fatal("candidate unavailable")
	}
	read := func(file string) []byte {
		data, err := os.ReadFile("../../internal/supplychain/testdata/" + file + ".json")
		if err != nil {
			t.Fatal(err)
		}
		return bytes.ReplaceAll(data, []byte("sha256:"+strings.Repeat("a", 64)), []byte(id.ManifestDigest))
	}
	return id, read("syft"), read("grype")
}

func TestReviewSupplyClock(t *testing.T) {
	id, s, g := reports(t)
	boundary := time.Date(2026, 2, 6, 0, 0, 0, 0, time.UTC)
	for delta, want := range map[time.Duration]string{0: "fresh", 1: "stale", -6 * 24 * time.Hour: ""} {
		data, err := reviewSummary(id, sbomPin, scanPin, s, g, boundary.Add(delta))
		if want == "" {
			if err == nil || data != nil {
				t.Fatal("accepted future report")
			}
			continue
		}
		if err != nil || !bytes.Contains(data, []byte(`"freshness":"`+want+`"`)) {
			t.Fatal(want, err)
		}
	}
}

func TestReviewSupplyCLI(t *testing.T) {
	dir := t.TempDir()
	bin := filepath.Join(dir, "usecloud")
	if out, err := exec.Command("go", "build", "-o", bin, ".").CombinedOutput(); err != nil {
		t.Fatalf("build: %v %s", err, out)
	}
	help, err := exec.Command(bin, "app").CombinedOutput()
	if err == nil || !bytes.Contains(help, []byte("validate <manifest>")) || !bytes.Contains(help, []byte("verify <package>")) || !bytes.Contains(help, []byte("usecloud app review-supply <app> <service> --sbom PATH --scan PATH --expected-sbom sha256:HEX --expected-scan sha256:HEX")) {
		t.Fatal("general usage must list review-supply and legacy commands")
	}
	helpCmd := exec.Command(bin, "app", "compare-supply", "--help")
	var stdout, stderr bytes.Buffer
	helpCmd.Stdout, helpCmd.Stderr = &stdout, &stderr
	if err := helpCmd.Run(); err != nil || stderr.Len() != 0 || !strings.Contains(stdout.String(), "linux/amd64") || !strings.Contains(stdout.String(), "sha256:") {
		t.Fatal("standalone comparison help")
	}
	_, example, ok := strings.Cut(stdout.String(), "Example with independently obtained hashes:")
	if !ok {
		t.Fatal("missing example")
	}
	for _, flag := range []string{"--sbom ", "--scan ", "--expected-sbom ", "--expected-scan "} {
		if strings.Count(example, flag) != 2 {
			t.Fatal("missing pair option", flag)
		}
	}
	invalid := exec.Command(bin, "app", "compare-supply", "--help", "unexpected")
	stdout.Reset()
	stderr.Reset()
	invalid.Stdout, invalid.Stderr = &stdout, &stderr
	if err := invalid.Run(); err == nil || invalid.ProcessState.ExitCode() != 1 || stdout.Len() != 0 || stderr.String() != errCompareUsage.Error()+"\n" {
		t.Fatal("invalid invocation")
	}
	id, s, g := reports(t)
	write := func(name string, b []byte) string {
		p := filepath.Join(dir, "private-marker-"+name)
		if err := os.WriteFile(p, b, 0600); err != nil {
			t.Fatal(err)
		}
		return p
	}
	args := []string{"app", "review-supply", "syncthing", "main", "--sbom", write("inventory", s), "--scan", write("scan", g), "--expected-sbom", sbomPin, "--expected-scan", scanPin}
	invoke := func(ok bool, a ...string) map[string]any {
		t.Helper()
		ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
		defer cancel()
		cmd := exec.CommandContext(ctx, bin, a...)
		var out, diag bytes.Buffer
		cmd.Stdout = &out
		cmd.Stderr = &diag
		err := cmd.Run()
		if ctx.Err() != nil || (err == nil) != ok {
			t.Fatalf("unexpected result %v %s", err, diag.String())
		}
		for _, marker := range []string{"private-marker", "REDACT-ME", "password", "example", "CVE-", "configuration", sbomPin, scanPin, dir} {
			if strings.Contains(out.String()+diag.String(), marker) {
				t.Fatal("sensitive output")
			}
		}
		if !ok {
			if out.Len() != 0 || diag.Len() == 0 || diag.Len() > 180 || strings.Count(diag.String(), "\n") != 1 {
				t.Fatal("unexpected failure output")
			}
			return nil
		}
		var result map[string]any
		if diag.Len() != 0 || json.Unmarshal(out.Bytes(), &result) != nil {
			t.Fatal("expected one JSON aggregate")
		}
		return result
	}
	compare := append([]string{"app", "compare-supply", "syncthing", "main", "--before"}, args[4:]...)
	compare = append(compare, "--after")
	compare = append(compare, args[4:]...)
	same := invoke(true, compare...)
	if same["changes"].(map[string]any)["unchanged"] != 5.0 || same["databaseBuildOrder"] != "equal" {
		t.Fatal("comparison")
	}
	for _, i := range []int{10, 12, 19, 21} {
		bad := append([]string(nil), compare...)
		bad[i] = "sha256:" + strings.Repeat("0", 64)
		invoke(false, bad...)
	}
	invoke(false, compare[:21]...)
	changed := append([]string(nil), compare...)
	update := func(pathIndex, pinIndex int, name string, data []byte) {
		changed[pathIndex] = write(name, data)
		changed[pinIndex] = fmt.Sprintf("sha256:%x", sha256.Sum256(data))
	}
	update(15, 19, "after-sbom", bytes.ReplaceAll(s, []byte("4444444444444444"), []byte("5555555555555555")))
	update(17, 21, "after-scan", bytes.ReplaceAll(g, []byte("High"), []byte("Medium")))
	delta := invoke(true, changed...)["changes"].(map[string]any)
	if delta["packagesAdded"] != 1.0 || delta["packagesMissing"] != 1.0 || delta["changed"] != 1.0 {
		t.Fatal("four independent commitments")
	}
	changed[16] = "--sbom"
	invoke(false, changed...)
	changed[16] = "--scan"
	update(17, 21, "malformed", []byte("{"))
	invoke(false, changed...)
	got := invoke(true, args...)
	if len(got) != 21 {
		t.Fatal("unexpected output fields", len(got))
	}
	for key, want := range map[string]any{"origin": "unproven", "binding": "imported_unverified", "runtime": "unknown", "incomplete": true, "sbomLink": "unknown", "manifestDigest": id.ManifestDigest, "revision": id.Revision, "platform": id.Platform, "packageCount": 4.0, "matchCount": 4.0, "ignoredCount": 1.0, "unmatchedCount": 1.0} {
		if got[key] != want {
			t.Fatal(key, got[key])
		}
	}
	if got["severityCounts"].(map[string]any)["high"] != 1.0 || got["fixCounts"].(map[string]any)["fixed"] != 1.0 {
		t.Fatal("wrong aggregate")
	}
	replace := func(i int, v string) []string { a := append([]string(nil), args...); a[i] = v; return a }
	for _, a := range [][]string{args[:2], args[:11], append(args, "--scan", args[7]), replace(2, "jellyfin"), replace(3, "db"), replace(4, "--private-marker"), replace(4, "--scan"), replace(5, ""), replace(9, scanPin), replace(11, sbomPin), replace(9, strings.ToUpper(sbomPin))} {
		invoke(false, a...)
	}
	// Recommit synthetic mutations to reach the parser beyond its checksum gate.
	scan := func(data []byte, ok bool) map[string]any {
		a := replace(7, write("altered", data))
		a[11] = fmt.Sprintf("sha256:%x", sha256.Sum256(data))
		return invoke(ok, a...)
	}
	for _, pair := range [][2]string{{"amd64", "arm64"}, {id.ManifestDigest, "sha256:" + strings.Repeat("0", 64)}, {"0.124.0", "0.123.0"}, {"2026-02-01T00:00:00Z", "2999-01-01T00:00:00Z"}, {"{", `{"matches":[],`}} {
		scan(bytes.Replace(g, []byte(pair[0]), []byte(pair[1]), 1), false)
	}
	scan(g[:20], false)
	undated := scan(bytes.Replace(g, []byte("        \"built\": \"2026-02-01T00:00:00Z\",\n"), nil, 1), true)
	if undated["freshness"] != "unknown" || undated["databaseBuilt"] != nil {
		t.Fatal("invented date")
	}
	_, tail, ok := bytes.Cut(g, []byte(`"ignoredMatches"`))
	if !ok {
		t.Fatal("fixture")
	}
	ignored := scan(append([]byte(`{"matches":[],"ignoredMatches"`), tail...), true)
	if ignored["matchCount"] != 0.0 || ignored["ignoredCount"] != 1.0 || ignored["incomplete"] != true || ignored["warning"] == nil {
		t.Fatal("ignored findings")
	}
	link, parent, fifo := filepath.Join(dir, "link"), filepath.Join(dir, "parent"), filepath.Join(dir, "fifo")
	for _, err := range []error{os.Symlink(args[5], link), os.Symlink(dir, parent), unix.Mkfifo(fifo, 0600)} {
		if err != nil {
			t.Fatal(err)
		}
	}
	large := write("large", nil)
	if err := os.Truncate(large, supplychain.MaxBytes+1); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{link, filepath.Join(parent, filepath.Base(args[5])), fifo, dir, large, filepath.Join(dir, "missing")} {
		invoke(false, replace(5, p)...)
	}
}

func TestReviewRejectsSubstituteProcBeforeIO(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "self", "fd")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	input := filepath.Join(root, "input")
	if err := os.WriteFile(input, []byte("synthetic"), 0600); err != nil {
		t.Fatal(err)
	}
	fd, err := unix.Open(input, unix.O_PATH|unix.O_CLOEXEC, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer unix.Close(fd)
	trap := filepath.Join(dir, fmt.Sprint(fd))
	if err := unix.Mkfifo(trap, 0600); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(root, "alias")
	if err := os.Symlink("/proc", link); err != nil {
		t.Fatal(err)
	}
	watch, err := unix.InotifyInit1(unix.IN_NONBLOCK | unix.IN_CLOEXEC)
	if err != nil {
		t.Fatal(err)
	}
	defer unix.Close(watch)
	if _, err := unix.InotifyAddWatch(watch, trap, unix.IN_OPEN); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{root, filepath.Join(root, "absent"), input, link, "/proc/self", fmt.Sprintf("/proc/%d", os.Getpid())} {
		n, err := reopenReport(path, fd)
		if n >= 0 {
			unix.Close(n)
			t.Fatal("unexpected descriptor")
		}
		if err != errReviewInput {
			t.Fatal("expected fixed refusal")
		}
	}
	if _, err := unix.Read(watch, make([]byte, 4096)); err != unix.EAGAIN {
		t.Fatal("unexpected FIFO access or watch failure")
	}
}
