//go:build upgraderehearsal

package database

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"net/url"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Only an ephemeral Unix socket in a private, newly created directory.
// Never accept an operator's DSN, existing backup or restore destination.
type rehearsal struct {
	t      *testing.T
	ctx    context.Context
	socket string
	role   string
}

func newRehearsal(t *testing.T) rehearsal {
	t.Helper()
	for _, pair := range os.Environ() {
		key, _, _ := strings.Cut(pair, "=")
		if strings.HasPrefix(key, "PG") {
			t.Setenv(key, "")
			if err := os.Unsetenv(key); err != nil {
				t.Fatal(err)
			}
		}
	}
	t.Setenv("USECLOUD_TEST_DATABASE_URL", "")
	t.Setenv("CLOUD_CORE_DATABASE_URL", "")
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	t.Cleanup(cancel)
	owner, err := user.Current()
	if err != nil || owner.Uid == "0" || !regexp.MustCompile("^[a-zA-Z0-9_-]+$").MatchString(owner.Username) {
		t.Fatal("need an unprivileged local PostgreSQL peer")
	}
	temp := os.TempDir()
	if !filepath.IsAbs(temp) || !regexp.MustCompile("^[a-zA-Z0-9_./-]+$").MatchString(temp) || len(temp) > 64 {
		t.Fatal("need a short, simple absolute TMPDIR")
	}
	socket, err := os.MkdirTemp(temp, "uc-up-")
	if err != nil {
		t.Fatal(err)
	}
	r := rehearsal{t, ctx, socket, owner.Username}
	data := filepath.Join(socket, "cluster")
	t.Cleanup(func() {
		if _, err := os.Stat(filepath.Join(data, "postmaster.pid")); !os.IsNotExist(err) {
			stop, done := context.WithTimeout(context.Background(), 15*time.Second)
			defer done()
			if err := exec.CommandContext(stop, "pg_ctl", "-D", data, "-m", "fast", "-w", "stop").Run(); err != nil {
				t.Error("could not stop temporary PostgreSQL; preserving its directory")
				return
			}
		}
		if err := os.RemoveAll(socket); err != nil {
			t.Error(err)
		}
	})
	r.run("initdb", "-D", data, "--no-locale", "-E", "UTF8", "-U", r.role, "--auth-local=peer", "--auth-host=reject")
	config := "listen_addresses=''\nunix_socket_directories='" + socket + "'\nunix_socket_permissions=0700\n"
	if err := os.WriteFile(filepath.Join(data, "postgresql.auto.conf"), []byte(config), 0600); err != nil {
		t.Fatal(err)
	}
	r.run("pg_ctl", "-D", data, "-l", filepath.Join(socket, "server.log"), "-w", "start")
	admin := r.connect("postgres")
	r.exec(admin, "CREATE DATABASE rehearsal_source TEMPLATE template0")
	return r
}

func (r rehearsal) run(name string, args ...string) []byte {
	r.t.Helper()
	out, err := exec.CommandContext(r.ctx, name, args...).Output()
	if err != nil {
		r.t.Fatalf("%s: %v", name, err)
	}
	return out
}

func (r rehearsal) url(db string) string {
	return "postgres://" + r.role + "@localhost:5432/" + db + "?sslmode=disable&host=" + url.QueryEscape(r.socket)
}

func (r rehearsal) connect(db string) *pgx.Conn {
	r.t.Helper()
	c, err := pgx.Connect(r.ctx, r.url(db))
	if err != nil {
		r.t.Fatal(err)
	}
	r.t.Cleanup(func() { c.Close(context.Background()) })
	return c
}

func (r rehearsal) exec(c *pgx.Conn, sql string, args ...any) {
	r.t.Helper()
	if _, err := c.Exec(r.ctx, sql, args...); err != nil {
		r.t.Fatal(err)
	}
}

var errDamage = errors.New("dump checksum mismatch")
var errTarget = errors.New("restore requires a newly created recovery database")

func (r rehearsal) restore(admin *pgx.Conn, dump []byte, expected [32]byte) error {
	if sha256.Sum256(dump) != expected {
		return errDamage
	}
	// Never infer emptiness from a subset of catalogs. Only this call can
	// create the target in the rehearsal's private cluster. No reuse or cleanup
	// of an existing database, even if a previous restore failed.
	if admin.Config().Database != "postgres" || admin.Config().Host != r.socket {
		return errTarget
	}
	if _, err := admin.Exec(r.ctx, "CREATE DATABASE rehearsal_restore TEMPLATE template0"); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "42P04" {
			return errTarget
		}
		return err
	}
	cmd := exec.CommandContext(r.ctx, "pg_restore", "--single-transaction", "--exit-on-error", "--no-owner", "--no-privileges", "--dbname", r.url("rehearsal_restore"))
	cmd.Stdin = bytes.NewReader(dump)
	return cmd.Run()
}
