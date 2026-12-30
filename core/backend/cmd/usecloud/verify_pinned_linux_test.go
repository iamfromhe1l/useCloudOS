//go:build linux

package main

import (
	"archive/zip"
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"go.yaml.in/yaml/v3"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/registrytest"
)

func pinFixture(t *testing.T) ([]byte, []byte, packagePins) {
	t.Helper()
	dir := t.TempDir()
	m := registrytest.Manifest()
	m.Metadata.Version = "1.2.3+fixture"
	manifest, err := yaml.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.Mkdir(filepath.Join(dir, "backend"), 0700); err != nil {
		t.Fatal(err)
	}
	content := []byte("synthetic-private-marker")
	for name, v := range map[string][]byte{"manifest.yaml": manifest, "backend/service": content} {
		if err = os.WriteFile(filepath.Join(dir, name), v, 0600); err != nil {
			t.Fatal(err)
		}
	}
	raw, err := apppackage.Pack(dir)
	if err != nil {
		t.Fatal(err)
	}
	public, key, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	signed, err := apppackage.Sign(raw, key, "synthetic", "private-publisher")
	if err != nil {
		t.Fatal(err)
	}
	// Construct content and signer expectations independently of the signed ZIP.
	listing := fmt.Sprintf("usecloud-content-v1\n%x %d backend/service\n%x %d manifest.yaml\n", sha256.Sum256(content), len(content), sha256.Sum256(manifest), len(manifest))
	return raw, signed, packagePins{m.Metadata.ID, m.Metadata.Version, pinHash(signed), pinHash([]byte(listing)), pinHash(public)}
}

func pinHash(data []byte) string { return fmt.Sprintf("%x", sha256.Sum256(data)) }

func TestVerifyPinnedCLI(t *testing.T) {
	unsigned, signed, p := pinFixture(t)
	dir := t.TempDir()
	bin := filepath.Join(dir, "usecloud")
	if out, err := exec.Command("go", "build", "-o", bin, ".").CombinedOutput(); err != nil {
		t.Fatalf("build %v %s", err, out)
	}
	file := filepath.Join(dir, "private-marker.usecloud")
	write := func(data []byte) {
		if err := os.WriteFile(file, data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	write(signed)
	if err := exec.Command(bin, "app", "verify", file).Run(); err != nil {
		t.Fatal("legacy verify", err)
	}
	help, err := exec.Command(bin, "app", "verify-pinned", "--help").Output()
	if err != nil || !bytes.Contains(help, []byte("--signer-key-id")) {
		t.Fatal("help")
	}
	args := []string{"app", "verify-pinned", file, "--app", p.app, "--version", p.version, "--archive-sha256", p.archive, "--content-sha256", p.content, "--signer-key-id", p.signer}
	invoke := func(ok bool, a []string) {
		t.Helper()
		cmd := exec.Command(bin, a...)
		var out, diag bytes.Buffer
		cmd.Stdout, cmd.Stderr = &out, &diag
		err := cmd.Run()
		if !ok {
			if err == nil || cmd.ProcessState.ExitCode() != 1 || out.Len() != 0 || (diag.String() != errPinnedUsage.Error()+"\n" && diag.String() != errPinnedInput.Error()+"\n") {
				t.Fatal("failure contract")
			}
			return
		}
		var got map[string]string
		if err != nil || diag.Len() != 0 || json.Unmarshal(out.Bytes(), &got) != nil || len(got) != 6 || got["pins"] != "matched" || got["signature"] != "verified" || got["binding"] != "imported_unverified" || got["trust"] != "unverified" || got["installation"] != "not_assessed" || got["admission"] != "not_assessed" {
			t.Fatal("unsafe or missing result", err)
		}
	}
	invoke(true, args)
	bad := func(i int, v string) { a := append([]string{}, args...); a[i] = v; invoke(false, a) }
	for i, v := range map[int]string{4: "other", 6: "1.2.3", 8: p.signer, 10: p.archive, 12: p.content, 11: "--app", 9: "--unknown"} {
		bad(i, v)
	}
	bad(8, strings.ToUpper(p.archive))
	invoke(false, args[:11])
	invoke(false, append(args, "--app", p.app))
	link := file + ".link"
	if err := os.Symlink(file, link); err != nil {
		t.Fatal(err)
	}
	bad(2, link)
	bad(2, dir)
	write(unsigned)
	bad(8, pinHash(unsigned))
	if err := os.Truncate(file, apppackage.MaxArchiveBytes+1); err != nil {
		t.Fatal(err)
	}
	invoke(false, args)
}

func TestPinnedZIP(t *testing.T) {
	_, signed, p := pinFixture(t)
	if !p.matches(signed) {
		t.Fatal("valid package")
	}
	reject := func(name string, data []byte) {
		t.Helper()
		q := p
		q.archive = pinHash(data)
		if q.matches(data) {
			t.Error("accepted", name)
		}
	}
	reject("truncated", signed[:len(signed)-1])
	reject("trailing", append(bytes.Clone(signed), 0))
	reject("local alias", bytes.Replace(signed, []byte("backend/service"), []byte("backend/servicE"), 1))
	many := bytes.Clone(signed)
	binary.LittleEndian.PutUint16(many[len(many)-12:], 2049)
	binary.LittleEndian.PutUint16(many[len(many)-14:], 2049)
	reject("too many", many)
	z, err := zip.NewReader(bytes.NewReader(signed), int64(len(signed)))
	if err != nil {
		t.Fatal(err)
	}
	rewrite := func(extra string, change func(string, []byte) []byte) []byte {
		var buf bytes.Buffer
		w := zip.NewWriter(&buf)
		add := func(name string, data []byte) {
			f, err := w.Create(name)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = f.Write(data); err != nil {
				t.Fatal(err)
			}
		}
		for _, f := range z.File {
			r, err := f.Open()
			if err != nil {
				t.Fatal(err)
			}
			b, err := io.ReadAll(r)
			if r.Close() != nil || err != nil {
				t.Fatal("read fixture")
			}
			if change != nil {
				b = change(f.Name, b)
			}
			add(f.Name, b)
		}
		if extra != "" {
			add(extra, []byte("extra"))
		}
		if err := w.Close(); err != nil {
			t.Fatal(err)
		}
		return buf.Bytes()
	}
	control := rewrite("", nil)
	q := p
	q.archive = pinHash(control)
	if !q.matches(control) {
		t.Fatal("rewritten control")
	}
	for _, name := range []string{"backend/service", "backend/SERVICE", "Backend/other", "backend", "backend/service/data", "../file", "/root", "a\\b", "a./b", "signature/signature.json"} {
		if _, ok := strictPackageZIP(rewrite(name, nil)); ok {
			t.Errorf("accepted alias %q", name)
		}
	}
	duplicate := rewrite("", func(name string, data []byte) []byte {
		if name == "signature/signature.json" {
			return append([]byte(`{"formatVersion":1,`), data[1:]...)
		}
		return data
	})
	reject("duplicate signature field", duplicate)
	reject("modified content", rewrite("", func(name string, data []byte) []byte {
		if name == "backend/service" {
			data[0] ^= 1
		}
		return data
	}))
	reject("forged signature", rewrite("", func(name string, data []byte) []byte {
		if name == "signature/signature.json" {
			return bytes.Replace(data, []byte("private-publisher"), []byte("altered-publisher"), 1)
		}
		return data
	}))
}

func TestPinnedTimeout(t *testing.T) {
	done := make(chan bool, 1)
	var out bytes.Buffer
	for _, ready := range []bool{false, true} {
		if ready {
			done <- true
		}
		if emitPinned(done, time.Unix(1, 0), &out) != errPinnedInput || out.Len() != 0 {
			t.Fatal("late output")
		}
	}
}
