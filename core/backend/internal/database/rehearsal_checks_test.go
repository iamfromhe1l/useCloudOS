//go:build upgraderehearsal

package database

import (
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const journalSQL = "SELECT string_agg(name, ',' ORDER BY name) FROM schema_migrations"

// Include generated values, full journal timestamps and post-migration evidence.
func (r rehearsal) upgradedState(c *pgx.Conn) string {
	return r.scalar(c, `SELECT jsonb_build_array(
 (SELECT jsonb_object_agg(token_hash,generation) FROM sessions),
 (SELECT jsonb_agg(j ORDER BY name) FROM schema_migrations j),
 (SELECT jsonb_agg(p ORDER BY app_id,version) FROM trusted_release_pins p),
 (SELECT jsonb_agg(d ORDER BY app_id,version,revision) FROM release_pin_decisions d))::text`)
}

const catalogSQL = `SELECT jsonb_agg(to_jsonb(c) ORDER BY table_name,ordinal_position)::text FROM
 (SELECT table_name,ordinal_position,column_name,udt_name,is_nullable,column_default,is_identity
 FROM information_schema.columns WHERE table_schema='public') c`

func (r rehearsal) verifyOld(c *pgx.Conn, names []string, baseline [32]byte, catalog string) {
	r.t.Helper()
	if r.records(c) != baseline || r.scalar(c, journalSQL) != strings.Join(names[:6], ",") || r.scalar(c, catalogSQL) != catalog {
		r.t.Fatal("old records, journal or schema changed")
	}
}

// Conflict late in 008, after the session backfill and pin table creation.
// Only the deliberate obstruction may remain once Open has returned.
func (r rehearsal) failedOpen(c *pgx.Conn, names []string, baseline [32]byte, catalog string) {
	r.exec(c, "CREATE TABLE release_pin_decisions (sentinel boolean)")
	db, err := Open(r.ctx, r.url("rehearsal_source"))
	if db != nil {
		db.Pool.Close()
		r.t.Fatal("unexpected migration success")
	}
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "42P07" || !strings.Contains(err.Error(), names[7]) {
		r.t.Fatal("expected duplicate relation during 008", err)
	}
	r.exec(c, "DROP TABLE release_pin_decisions")
	r.verifyOld(c, names, baseline, catalog)
	r.t.Log("008 failure rolled back 007, partial pin schema and journal")
}

func (r rehearsal) concurrentOpen(c *pgx.Conn) {
	// Hold exactly the production migration lock until both calls are queued.
	r.exec(c, "BEGIN; SELECT pg_advisory_xact_lock(7265401)")
	done := make(chan error, 2)
	for range 2 {
		go func() {
			db, err := Open(r.ctx, r.url("rehearsal_source"))
			if db != nil {
				db.Pool.Close()
			}
			done <- err
		}()
	}
	deadline := time.Now().Add(10 * time.Second)
	for r.scalar(c, `SELECT count(*)::text FROM pg_locks WHERE locktype='advisory'
 AND objid=7265401 AND NOT granted`) != "2" {
		if time.Now().After(deadline) {
			r.t.Fatal("both Open calls did not reach migration lock")
		}
		time.Sleep(10 * time.Millisecond)
	}
	r.exec(c, "COMMIT")
	for range 2 {
		if err := <-done; err != nil {
			r.t.Fatal(err)
		}
	}
	r.t.Log("two queued Open calls completed")
}

func (r rehearsal) reject(c *pgx.Conn, code, sql string) {
	r.t.Helper()
	_, err := c.Exec(r.ctx, sql)
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != code {
		r.t.Fatalf("expected PostgreSQL %s, got %v", code, err)
	}
}

func (r rehearsal) upgrade(c *pgx.Conn, names []string, baseline [32]byte, catalog string) {
	r.failedOpen(c, names, baseline, catalog)
	r.concurrentOpen(c)
	if r.scalar(c, journalSQL) != strings.Join(names, ",") || r.records(c) != baseline ||
		r.scalar(c, "SELECT count(DISTINCT generation)::text FROM sessions") != "2" {
		r.t.Fatal("upgrade changed legacy rows or lost generations")
	}
	r.reject(c, "23505", "UPDATE sessions SET generation=(SELECT generation FROM sessions WHERE user_id='a') WHERE user_id='b'")
	r.reject(c, "23502", "UPDATE sessions SET generation=NULL WHERE user_id='a'")
	pin := `INSERT INTO trusted_release_pins(app_id,version,archive_sha256,content_sha256,signer_key_id,approved_by,expires_at)
 SELECT 'sample','1.0.0',repeat('a',64),repeat('b',64),repeat('d',64),family_subject,now()+interval '1 day' FROM users WHERE id='a'`
	r.exec(c, pin)
	r.reject(c, "23505", pin)
	r.reject(c, "P0001", "DELETE FROM trusted_release_pins")
	r.reject(c, "23503", `INSERT INTO release_pin_decisions(app_id,version,revision,decided_by) VALUES ('missing','1.0.0',1,gen_random_uuid())`)
	upgraded := r.upgradedState(c)
	db, err := Open(r.ctx, r.url("rehearsal_source"))
	if err != nil {
		r.t.Fatal(err)
	}
	defer db.Pool.Close()
	app, err := db.Get(r.ctx, "sample")
	if err != nil || app.Manifest.Metadata.ID != "sample" || app.Manifest.Metadata.Version != "1.0.0" || !app.Has("storage.shared.read") || app.Has("storage.shared.write") {
		r.t.Fatal("registry read after reopen")
	}
	if r.records(c) != baseline || upgraded != r.upgradedState(c) || r.scalar(c, "SELECT count(*)::text FROM release_pin_heads") != "1" {
		r.t.Fatal("reopen changed migrated state")
	}
	r.t.Log("001–008 journal, session generations, release constraints and registry reopen verified")
}
