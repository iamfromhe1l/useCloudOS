//go:build linux

package main

import (
	"bytes"
	"context"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

// Opt in with the absolute path to go test -c ./core/backend/internal/gateway.
// Keep Core and the independently built Backup module in separate processes.
func testEntryGateway(t *testing.T, h http.Handler, plan string) {
	binary := os.Getenv("USECLOUD_TEST_BACKUP_GATEWAY")
	if binary == "" {
		t.Skip("gateway test binary not supplied")
	}
	if !filepath.IsAbs(binary) {
		t.Fatal("expected absolute gateway test binary path")
	}
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, "backup"), 0700); err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("unix", filepath.Join(root, "backup", "backup.sock"))
	if err != nil {
		t.Fatal(err)
	}
	srv := http.Server{Handler: h}
	go srv.Serve(listener)
	defer srv.Close()
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, binary, "-test.run=^TestBackupEntryReadRevocation$", "-test.v")
	cmd.Dir = "../../../../../core/backend/internal/gateway"
	cmd.Env = []string{"USECLOUD_TEST_ENTRY_SOCKET_ROOT=" + root, "USECLOUD_TEST_ENTRY_PLAN=" + plan}
	out, err := cmd.CombinedOutput()
	if err != nil || !bytes.Contains(out, []byte("--- PASS: TestBackupEntryReadRevocation ")) {
		t.Fatalf("gateway regression: %v %s", err, out)
	}
}
