//go:build upgraderehearsal

package database

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"os"
	"os/exec"
	"testing"

	"github.com/jackc/pgx/v5"
	"usecloudos/backend/migrations"
)

const seedUpgrade = `
INSERT INTO users(id,username,password_hash,role) VALUES
 ('a','owner','synthetic','admin'),('b','member','synthetic','user');
INSERT INTO sessions(token_hash,user_id,expires_at,revoked_at) VALUES
 (repeat('a',64),'a',now()+interval '1 day',NULL),
 (repeat('b',64),'b',now()+interval '1 day',now());
INSERT INTO household_memberships(user_id,generation) VALUES('b',repeat('c',64));
INSERT INTO platform_settings VALUES ('language','"en"');
INSERT INTO publisher_keys(key_id,publisher_id,publisher_name,public_key,trusted,source)
 VALUES (repeat('d',64),'fixture','Fixture','synthetic',true,'fixture');
INSERT INTO installed_apps(id,record) VALUES ('sample',jsonb_build_object(
 'manifest','{"metadata":{"id":"sample","version":"1.0.0"}}'::jsonb,
 'status','stopped','publisherKey',repeat('d',64),'digest',repeat('e',64),
 'grants',jsonb_build_array('storage.shared.read')));
INSERT INTO app_versions(app_id,version,digest,publisher_key) VALUES
 ('sample','1.0.0',repeat('e',64),repeat('d',64));
INSERT INTO app_permissions VALUES ('sample','storage.shared.read',true),('sample','storage.shared.write',false);
INSERT INTO install_attempts VALUES ('00000000-0000-0000-0000-000000000001','a','a','sample',repeat('e',64),'registered');`

func (r rehearsal) seed(c *pgx.Conn) []string {
	r.exec(c, "CREATE TABLE schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())")
	entries, err := migrations.Files.ReadDir(".")
	if err != nil {
		r.t.Fatal(err)
	}
	if len(entries) != 8 || entries[6].Name() != "007_session_generation.sql" || entries[7].Name() != "008_trusted_release_pins.sql" {
		r.t.Fatal("review rehearsal for changed schema")
	}
	var names []string
	for i, e := range entries {
		names = append(names, e.Name())
		if i >= 6 {
			continue
		}
		sql, err := migrations.Files.ReadFile(e.Name())
		if err != nil {
			r.t.Fatal(err)
		}
		r.exec(c, string(sql))
		r.exec(c, "INSERT INTO schema_migrations(name) VALUES ($1)", e.Name())
	}
	r.exec(c, seedUpgrade)
	return names
}

func (r rehearsal) scalar(c *pgx.Conn, sql string) string {
	r.t.Helper()
	var value string
	if err := c.QueryRow(r.ctx, sql).Scan(&value); err != nil {
		r.t.Fatal(err)
	}
	return value
}

// Preserve entire rows (including timestamps and the six original journal
// entries). Only generation and the two newly applied migrations may differ.
func (r rehearsal) records(c *pgx.Conn) [32]byte {
	h := sha256.New()
	for _, table := range []string{"users", "sessions", "household_memberships", "platform_settings", "publisher_keys", "installed_apps", "app_versions", "app_permissions", "install_attempts", "schema_migrations"} {
		row, where := "to_jsonb(x)", ""
		if table == "sessions" {
			row += " - 'generation'"
		}
		if table == "schema_migrations" {
			where = " WHERE name < '007'"
		}
		value := r.scalar(c, "SELECT jsonb_agg(v ORDER BY v)::text FROM (SELECT "+row+" AS v FROM "+table+" x"+where+") s")
		h.Write([]byte(table + ":" + value + "\n"))
	}
	return [32]byte(h.Sum(nil))
}

func TestCoreUpgradeRecovery(t *testing.T) {
	r := newRehearsal(t)
	src := r.connect("rehearsal_source")
	admin := r.connect("postgres")
	names := r.seed(src)
	baseline := r.records(src)
	dump := r.run("pg_dump", "--format=custom", "--no-owner", "--no-privileges", "--dbname", r.url("rehearsal_source"))
	sum := sha256.Sum256(dump)
	if len(dump) == 0 || !errors.Is(r.restore(admin, dump[:len(dump)-1], sum), errDamage) {
		t.Fatal("damaged dump")
	}
	if !errors.Is(r.restore(src, dump, sum), errTarget) {
		t.Fatal("wrong target")
	}
	t.Logf("PG %s, snapshot 001–006, %d bytes", r.scalar(src, "SHOW server_version"), len(dump))
	validate := exec.CommandContext(r.ctx, "pg_restore", "--file", os.DevNull)
	validate.Stdin = bytes.NewReader(dump)
	if err := validate.Run(); err != nil {
		t.Fatal("cannot decode pre-upgrade dump", err)
	}
	catalog := r.scalar(src, catalogSQL)
	r.upgrade(src, names, baseline, catalog)
	upgraded := r.upgradedState(src)
	if err := r.restore(admin, dump, sum); err != nil {
		t.Fatal(err)
	}
	dst := r.connect("rehearsal_restore")
	r.verifyOld(dst, names, baseline, catalog)
	if !errors.Is(r.restore(admin, dump, sum), errTarget) {
		t.Fatal("nonempty restore target")
	}
	r.exec(dst, "BEGIN; UPDATE app_permissions SET granted=true")
	if r.records(dst) == baseline {
		t.Fatal("unexpected grant was not detected")
	}
	r.exec(dst, "UPDATE users SET disabled_at=now() WHERE id='b'")
	if r.scalar(dst, "SELECT count(*)::text FROM household_memberships") != "0" {
		t.Fatal("restored membership trigger did not fire")
	}
	r.exec(dst, "ROLLBACK")
	r.verifyOld(dst, names, baseline, catalog)
	if r.upgradedState(src) != upgraded || r.records(src) != baseline {
		t.Fatal("source changed during recovery")
	}
	t.Log("damaged dump, wrong target, repeat restore and grant drift rejected; independent 001–006 recovery verified")

	t.Run("existing_target", func(t *testing.T) { checkExistingTargets(t, dump, sum) })
}

func checkExistingTargets(t *testing.T, dump []byte, sum [32]byte) {
	for _, tc := range []struct{ name, seed, read string }{
		{name: "already_empty"},
		{"other_schema", `CREATE SCHEMA retained; CREATE TABLE retained.sentinel(value text); INSERT INTO retained.sentinel VALUES ('preserved')`, `SELECT value FROM retained.sentinel`},
		{"public_function", `CREATE FUNCTION public.sentinel() RETURNS text LANGUAGE SQL AS $$ SELECT 'preserved'::text $$`, `SELECT public.sentinel()`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := newRehearsal(t)
			admin := r.connect("postgres")
			r.exec(admin, "CREATE DATABASE rehearsal_restore TEMPLATE template0")
			dst := r.connect("rehearsal_restore")
			if tc.seed != "" {
				r.exec(dst, tc.seed)
			}
			// An attempted pg_restore would now fail with an executable lookup
			// error instead of the required errTarget.
			t.Setenv("PATH", t.TempDir())
			err := r.restore(admin, dump, sum)
			if !errors.Is(err, errTarget) {
				t.Errorf("expected errTarget, got %v", err)
			}
			if tc.read != "" && r.scalar(dst, tc.read) != "preserved" {
				t.Fatal("lost sentinel")
			}
			if r.scalar(dst, "SELECT (to_regclass('public.users') IS NULL)::text") != "true" {
				t.Fatal("existing database was modified")
			}
		})
	}
}
