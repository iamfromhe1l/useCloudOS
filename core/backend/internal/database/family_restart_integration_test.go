package database

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

// Opt-in local process lifecycle. Always owns a freshly initialized cluster,
// never stops a server identified by a caller-supplied connection string.
func TestPostgresFamilyMigrationAndProcessRestart(t *testing.T) {
	bin := os.Getenv("USECLOUD_TEST_POSTGRES_BIN")
	if bin == "" {
		t.Skip("set USECLOUD_TEST_POSTGRES_BIN to the local PostgreSQL binary directory")
	}
	if !filepath.IsAbs(bin) {
		t.Fatal("PostgreSQL binary directory must be absolute")
	}
	dir := t.TempDir()
	data := filepath.Join(dir, "data")
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	t.Cleanup(cancel)
	run := func(ctx context.Context, name string, args ...string) error {
		cmd := exec.CommandContext(ctx, filepath.Join(bin, name), args...)
		return cmd.Run()
	}
	if err := run(ctx, "initdb", "-D", data, "--auth-local=peer", "--auth-host=reject", "-E", "UTF8", "--no-locale"); err != nil {
		t.Fatalf("initdb: %v", err)
	}
	var process *exec.Cmd
	stop := func() error {
		if process == nil {
			return nil
		}
		stopCtx, finish := context.WithTimeout(context.Background(), 15*time.Second)
		defer finish()
		if err := run(stopCtx, "pg_ctl", "-D", data, "-m", "fast", "-w", "stop"); err != nil {
			return fmt.Errorf("pg_ctl stop: %w", err)
		}
		err := process.Wait()
		process = nil
		return err
	}
	t.Cleanup(func() {
		if err := stop(); err != nil {
			t.Errorf("disposable PostgreSQL cleanup: %v", err)
			// Reap only our own child even if graceful shutdown failed.
			if process != nil {
				cancel()
				_ = process.Wait()
				process = nil
			}
		}
	})
	start := func() int {
		process = exec.CommandContext(ctx, filepath.Join(bin, "postgres"), "-D", data, "-c", "listen_addresses=", "-k", dir)
		if err := process.Start(); err != nil {
			process = nil
			t.Fatal(err)
		}
		pid := process.Process.Pid
		for {
			if run(ctx, "pg_isready", "-h", dir, "-d", "postgres") == nil {
				return pid
			}
			select {
			case <-ctx.Done():
				t.Fatal("disposable PostgreSQL readiness deadline exceeded")
			case <-time.After(100 * time.Millisecond):
			}
		}
	}
	connection := url.URL{Scheme: "postgres", Path: "/postgres", RawQuery: url.Values{"host": {dir}, "sslmode": {"disable"}}.Encode()}
	t.Setenv("USECLOUD_TEST_DATABASE_URL", connection.String())
	first := start()
	familyMigrationAndReopen(t, func() {
		if err := stop(); err != nil {
			t.Fatalf("stop/wait old PostgreSQL process: %v", err)
		}
		second := start()
		if second == first {
			t.Fatal("expected a different PostgreSQL PID")
		}
		t.Logf("old PostgreSQL PID %d exited normally; new PID %d ready on the same data directory", first, second)
	})
}
