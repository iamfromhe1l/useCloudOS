package database

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database/releasepins"
)

type ReleasePin = releasepins.ReleasePin

func openPins(ctx context.Context, url string) (*releasepins.Registry, error) {
	db, err := Open(ctx, url)
	if err != nil {
		return nil, err
	}
	return &releasepins.Registry{Pool: db.Pool}, nil
}

// Independent synthetic approval inputs. No package, recipe or signing key.
func fixturePin() ReleasePin {
	return ReleasePin{App: "sample-app", Version: "1.2.3-rc.1+test", ArchiveSHA256: strings.Repeat("a", 64), ContentSHA256: strings.Repeat("b", 64), SignerKeyID: apppackage.Fingerprint(bytes.Repeat([]byte{42}, 32)), Expires: time.Now().UTC().Truncate(time.Second).Add(time.Hour)}
}

func TestReleasePinContract(t *testing.T) {
	p := fixturePin()
	if !p.Valid() {
		t.Fatal("valid fixture refused")
	}
	for _, bad := range []func(*ReleasePin){
		func(x *ReleasePin) { x.App = "App" },
		func(x *ReleasePin) { x.App = "../app" },
		func(x *ReleasePin) { x.Version = "v1.2.3" },
		func(x *ReleasePin) { x.Version = "1.2.03" },
		func(x *ReleasePin) { x.Version = "1.2.3+" + strings.Repeat("a", 123) },
		func(x *ReleasePin) { x.ArchiveSHA256 = strings.Repeat("A", 64) },
		func(x *ReleasePin) { x.ContentSHA256 = strings.Repeat("g", 64) },
		func(x *ReleasePin) { x.SignerKeyID = x.SignerKeyID[:63] },
		func(x *ReleasePin) { x.Expires = time.Time{} },
		func(x *ReleasePin) { x.Expires = x.Expires.Add(time.Nanosecond) },
	} {
		x := p
		bad(&x)
		if x.Valid() {
			t.Fatal("malformed pin accepted")
		}
	}
	raw, err := json.Marshal([]ReleasePin{p})
	if err != nil || string(raw) != "[{}]" || json.Unmarshal([]byte("{}"), &p) == nil || fmt.Sprintf("%#v", p) != "[release pin]" {
		t.Fatal("server-only pin exposed")
	}
}

func pinActor(t *testing.T, d *releasepins.Registry, id, role string) context.Context {
	t.Helper()
	ctx := t.Context()
	_, err := d.Pool.Exec(ctx, `INSERT INTO users(id,username,password_hash,role) VALUES($1,$1,'unused',$2)`, id, role)
	if err != nil {
		t.Fatal(err)
	}
	return pinSession(t, d, id, role, "initial")
}

func pinSession(t *testing.T, d *releasepins.Registry, id, role, label string) context.Context {
	t.Helper()
	ctx := t.Context()
	token := fmt.Sprintf("%x", sha256.Sum256([]byte("synthetic-"+id+label)))
	hash := fmt.Sprintf("%x", sha256.Sum256([]byte(token)))
	_, err := d.Pool.Exec(ctx, `INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')`, hash, id)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequestWithContext(ctx, http.MethodGet, "https://fixture.invalid/", nil)
	req.AddCookie(&http.Cookie{Name: "usecloud_session", Value: token})
	var actor context.Context
	auth.Auth{Pool: d.Pool}.Protect(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { actor = r.Context() })).ServeHTTP(httptest.NewRecorder(), req)
	if actor == nil || auth.User(actor).Role != role {
		t.Fatal("missing authenticated fixture")
	}
	return actor
}

func TestReleasePinPersistence(t *testing.T) {
	ctx, url := isolatedPostgres(t)
	d, err := openPins(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Pool.Close()
	admin := pinActor(t, d, "owner", "admin")
	user := pinActor(t, d, "reader", "user")
	p := fixturePin()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := d.Pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	deny := func(actor context.Context, x ReleasePin) {
		t.Helper()
		if got, err := d.CurrentReleasePin(actor, x.App, x.Version); err != releasepins.ErrReleasePin || got != (ReleasePin{}) {
			t.Fatal("unexpected pin")
		}
	}
	match := func() {
		t.Helper()
		if got, err := d.CurrentReleasePin(admin, p.App, p.Version); err != nil || got != p {
			t.Fatal("lost approval", err)
		}
	}
	for _, actor := range []context.Context{ctx, user} {
		if d.ApproveReleasePin(actor, p) == nil {
			t.Fatal("unauthorized approval")
		}
	}
	past := p
	past.Expires = time.Now().UTC().Add(-time.Hour).Truncate(time.Second)
	if d.ApproveReleasePin(admin, past) == nil {
		t.Fatal("expired approval")
	}
	deny(admin, p)
	if err = d.ApproveReleasePin(admin, p); err != nil {
		t.Fatal(err)
	}
	deny(admin, p) // Approval never enrolls a publisher.
	public := base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{42}, 32))
	exec(`INSERT INTO publisher_keys(key_id,publisher_id,publisher_name,public_key,source) VALUES($1,'fixture','Fixture',$2,'synthetic')`, p.SignerKeyID, public)
	deny(admin, p)
	exec("UPDATE publisher_keys SET trusted=true")
	match()
	for _, actor := range []context.Context{ctx, user} {
		deny(actor, p)
		if d.RevokeReleasePin(actor, p) == nil {
			t.Fatal("unauthorized revocation")
		}
	}
	for _, change := range []func(*ReleasePin){
		func(x *ReleasePin) { x.ArchiveSHA256 = strings.Repeat("c", 64) },
		func(x *ReleasePin) { x.ContentSHA256 = strings.Repeat("d", 64) },
		func(x *ReleasePin) { x.SignerKeyID = strings.Repeat("e", 64) },
		func(x *ReleasePin) { x.Expires = x.Expires.Add(time.Hour) },
	} {
		x := p
		change(&x)
		if d.ApproveReleasePin(admin, x) == nil || d.RevokeReleasePin(admin, x) == nil || d.RenewReleasePin(admin, x, x.Expires.Add(time.Hour)) == nil {
			t.Fatal("silent change")
		}
		match()
	}
	other := p
	other.Version = "1.2.3-rc.1+Test"
	deny(admin, other)
	other.App = "another"
	other.Version = p.Version
	deny(admin, other)
	reopened, err := openPins(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Pool.Close()
	d = reopened
	deny(admin, p)
	admin = pinSession(t, d, "owner", "admin", "reopened")
	match()
	if _, err = d.Pool.Exec(ctx, "UPDATE trusted_release_pins SET content_sha256=archive_sha256"); err == nil {
		t.Fatal("approval rebound")
	}
	match()
	exec("UPDATE publisher_keys SET public_key=$1", base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{11}, 32)))
	deny(admin, p)
	exec("UPDATE publisher_keys SET public_key=$1", public)
	exec("UPDATE users SET role='user' WHERE id='owner'")
	deny(admin, p)
	if d.RevokeReleasePin(admin, p) == nil {
		t.Fatal("stale admin")
	}
	exec("UPDATE users SET role='admin' WHERE id='owner'")
	match()
	exec("UPDATE publisher_keys SET revoked_at=now()")
	deny(admin, p)
	if d.RenewReleasePin(admin, p, p.Expires.Add(time.Hour)) == nil {
		t.Fatal("revoked publisher")
	}
	if err = d.RevokeReleasePin(admin, p); err != nil {
		t.Fatal("revocation after publisher loss", err)
	}
	if d.RevokeReleasePin(admin, p) == nil || d.ApproveReleasePin(admin, p) == nil {
		t.Fatal("decision replay")
	}
	if _, err = d.Pool.Exec(ctx, "DELETE FROM release_pin_decisions"); err == nil {
		t.Fatal("revocation removed")
	}
	var audited bool
	if err = d.Pool.QueryRow(ctx, `SELECT approved_by=u.family_subject AND decided_by=u.family_subject AND release_pin_decisions.expires_at IS NULL FROM trusted_release_pins JOIN release_pin_decisions USING(app_id,version) CROSS JOIN users u WHERE u.id='owner'`).Scan(&audited); err != nil || !audited {
		t.Fatal("decision evidence", err)
	}
}

func TestReleasePinConcurrentApproval(t *testing.T) {
	ctx, url := isolatedPostgres(t)
	d, err := openPins(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Pool.Close()
	admin := pinActor(t, d, "owner", "admin")
	p := fixturePin()
	public := base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{42}, 32))
	if _, err = d.Pool.Exec(ctx, `INSERT INTO publisher_keys(key_id,publisher_id,publisher_name,public_key,source,trusted) VALUES($1,'fixture','Fixture',$2,'synthetic',true)`, p.SignerKeyID, public); err != nil {
		t.Fatal(err)
	}
	q := p
	q.ArchiveSHA256 = strings.Repeat("d", 64)
	results := make(chan ReleasePin, 2)
	for _, x := range []ReleasePin{p, q} {
		go func() {
			if d.ApproveReleasePin(admin, x) != nil {
				x = ReleasePin{}
			}
			results <- x
		}()
	}
	a, b := <-results, <-results
	if (a == ReleasePin{}) == (b == ReleasePin{}) {
		t.Fatal("expected exactly one approval")
	}
	got, err := d.CurrentReleasePin(admin, p.App, p.Version)
	if err != nil || got != a && got != b {
		t.Fatal("winner not persisted")
	}
	if d.RevokeReleasePin(admin, got) != nil {
		t.Fatal("revoke")
	}
	if _, err = d.CurrentReleasePin(admin, p.App, p.Version); err == nil {
		t.Fatal("revoked pin resolved")
	}
}

func TestReleasePinExpiredAndRecycledAccount(t *testing.T) {
	ctx, url := isolatedPostgres(t)
	d, err := openPins(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Pool.Close()
	admin := pinActor(t, d, "owner", "admin")
	p := fixturePin()
	public := base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{42}, 32))
	if _, err = d.Pool.Exec(ctx, `INSERT INTO publisher_keys(key_id,publisher_id,publisher_name,public_key,source,trusted) VALUES($1,'fixture','Fixture',$2,'synthetic',true)`, p.SignerKeyID, public); err != nil {
		t.Fatal(err)
	}
	// A historical fixture avoids sleeping or altering the server clock.
	p.Expires = time.Now().UTC().Add(-time.Hour).Truncate(time.Second)
	if _, err = d.Pool.Exec(ctx, `INSERT INTO trusted_release_pins(app_id,version,archive_sha256,content_sha256,signer_key_id,expires_at,approved_by,approved_at)
 SELECT $1,$2,$3,$4,$5,$6,family_subject,now()-interval '1 day' FROM users WHERE id='owner'`,
		p.App, p.Version, p.ArchiveSHA256, p.ContentSHA256, p.SignerKeyID, p.Expires); err != nil {
		t.Fatal(err)
	}
	if _, err = d.CurrentReleasePin(admin, p.App, p.Version); err == nil {
		t.Fatal("expired decision resolved")
	}
	if d.ApproveReleasePin(admin, fixturePin()) == nil {
		t.Fatal("silent renewal")
	}
	if d.RenewReleasePin(admin, p, p.Expires.Add(time.Minute)) == nil {
		t.Fatal("renewed into past")
	}
	until := fixturePin().Expires
	if err = d.RenewReleasePin(admin, p, until); err != nil {
		t.Fatal(err)
	}
	renewed := p
	renewed.Revision++
	renewed.Expires = until
	if got, err := d.CurrentReleasePin(admin, p.App, p.Version); err != nil || got != renewed {
		t.Fatal("expired approval not renewed")
	}
	if d.RevokeReleasePin(admin, p) == nil || d.RevokeReleasePin(admin, renewed) != nil {
		t.Fatal("revocation CAS")
	}
	next := fixturePin()
	next.Version = "2.0.0"
	if err = d.ApproveReleasePin(admin, next); err != nil {
		t.Fatal(err)
	}
	if _, err = d.Pool.Exec(ctx, "UPDATE users SET family_subject=gen_random_uuid() WHERE id='owner'"); err != nil {
		t.Fatal(err)
	}
	if _, err = d.CurrentReleasePin(admin, next.App, next.Version); err == nil || d.RevokeReleasePin(admin, next) == nil || d.RenewReleasePin(admin, next, next.Expires.Add(time.Hour)) == nil {
		t.Fatal("stale incarnation")
	}
	next.Version = "3.0.0"
	if d.ApproveReleasePin(admin, next) == nil {
		t.Fatal("stale approval")
	}
}

func TestReleasePinRenewalCAS(t *testing.T) {
	ctx, url := isolatedPostgres(t)
	d, err := openPins(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Pool.Close()
	admin := pinActor(t, d, "owner", "admin")
	reader := pinActor(t, d, "reader", "user")
	p := fixturePin()
	until := p.Expires.Add(time.Hour)
	if err = d.ApproveReleasePin(admin, p); err != nil {
		t.Fatal(err)
	}
	if d.RenewReleasePin(admin, p, until) == nil {
		t.Fatal("unknown signer")
	}
	public := base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{42}, 32))
	if _, err = d.Pool.Exec(ctx, `INSERT INTO publisher_keys(key_id,publisher_id,publisher_name,public_key,source,trusted) VALUES($1,'fixture','Fixture',$2,'synthetic',true)`, p.SignerKeyID, public); err != nil {
		t.Fatal(err)
	}
	for _, actor := range []context.Context{reader, ctx} {
		if d.RenewReleasePin(actor, p, until) == nil {
			t.Fatal("unauthorized renewal")
		}
	}
	for _, invalid := range []time.Time{p.Expires, p.Expires.Add(-time.Minute), until.Add(time.Nanosecond)} {
		if d.RenewReleasePin(admin, p, invalid) == nil {
			t.Fatal("invalid extension")
		}
	}
	if err = d.RenewReleasePin(admin, p, until); err != nil {
		t.Fatal(err)
	}
	reopened, err := openPins(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Pool.Close()
	second := pinSession(t, reopened, "owner", "admin", "second")
	current, err := reopened.CurrentReleasePin(second, p.App, p.Version)
	expected := p
	expected.Expires = until
	expected.Revision = 1
	if err != nil || current != expected {
		t.Fatal("wrong revision")
	}
	if d.ReleasePinCurrent(admin, p) || !d.ReleasePinCurrent(admin, current) || d.ReleasePinCurrent(reader, current) {
		t.Fatal("snapshot validation")
	}
	if raw, err := json.Marshal(current); err != nil || string(raw) != "{}" {
		t.Fatal("decision leaked")
	}
	oldRevision, oldExpiry := current, current
	oldRevision.Revision--
	oldExpiry.Expires = p.Expires
	for _, stale := range []ReleasePin{p, oldRevision, oldExpiry} {
		if d.ReleasePinCurrent(admin, stale) {
			t.Fatal("stale snapshot")
		}
		if d.RenewReleasePin(admin, stale, until.Add(time.Hour)) == nil || d.RevokeReleasePin(admin, stale) == nil {
			t.Fatal("stale CAS")
		}
	}
	for _, revoke := range []bool{false, true} {
		results := make(chan error, 2)
		gate := make(chan struct{})
		go func() { <-gate; results <- d.RenewReleasePin(admin, current, current.Expires.Add(time.Hour)) }()
		go func() {
			<-gate
			if revoke {
				results <- reopened.RevokeReleasePin(second, current)
			} else {
				results <- reopened.RenewReleasePin(second, current, current.Expires.Add(2*time.Hour))
			}
		}()
		close(gate)
		a, b := <-results, <-results
		if (a == nil) == (b == nil) {
			t.Fatal("expected one CAS winner", a, b)
		}
		old := current
		current, err = d.CurrentReleasePin(admin, p.App, p.Version)
		if err != nil {
			if !revoke {
				t.Fatal(err)
			}
			break
		}
		if current.Revision != old.Revision+1 || !current.Expires.After(old.Expires) {
			t.Fatal("bad successor")
		}
		if revoke && d.RevokeReleasePin(admin, current) != nil {
			t.Fatal("explicit revoke after lost race")
		}
	}
	if _, err = d.CurrentReleasePin(admin, p.App, p.Version); err == nil {
		t.Fatal("revocation failed")
	}
	last := p
	var entries int
	if err = d.Pool.QueryRow(ctx, `SELECT max(revision)-1,max(expires_at),count(*) FROM release_pin_decisions WHERE decided_by=(SELECT family_subject FROM users WHERE id='owner')`).Scan(&last.Revision, &last.Expires, &entries); err != nil || entries < 3 || int64(entries) != last.Revision+1 {
		t.Fatal("incomplete history", err)
	}
	if d.ReleasePinCurrent(admin, last) || d.RenewReleasePin(admin, last, last.Expires.Add(time.Hour)) == nil || d.ApproveReleasePin(admin, p) == nil {
		t.Fatal("revocation undone")
	}
}

func TestReleasePinSessionBoundary(t *testing.T) {
	for name, sql := range map[string]string{
		"logout":     "UPDATE sessions SET revoked_at=now()",
		"rotation":   "UPDATE sessions SET generation=gen_random_uuid()",
		"expired":    "UPDATE sessions SET expires_at=now()",
		"idle":       "UPDATE sessions SET last_seen_at=now()-interval '13 hours'",
		"disabled":   "UPDATE users SET disabled_at=now()",
		"demotion":   "UPDATE users SET role='user'",
		"wrong pool": "", "closed pool": "", "development": "",
	} {
		t.Run(name, func(t *testing.T) {
			ctx, url := isolatedPostgres(t)
			d, err := openPins(ctx, url)
			if err != nil {
				t.Fatal(err)
			}
			defer d.Pool.Close()
			admin := pinActor(t, d, "owner", "admin")
			p := fixturePin()
			public := base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{42}, 32))
			if _, err = d.Pool.Exec(ctx, `INSERT INTO publisher_keys(key_id,publisher_id,publisher_name,public_key,source,trusted) VALUES($1,'fixture','Fixture',$2,'synthetic',true)`, p.SignerKeyID, public); err != nil {
				t.Fatal(err)
			}
			if d.ApproveReleasePin(admin, p) != nil || !d.ReleasePinCurrent(admin, p) {
				t.Fatal("positive control")
			}
			observer, err := openPins(ctx, url)
			if err != nil {
				t.Fatal(err)
			}
			defer observer.Pool.Close()
			switch name {
			case "wrong pool":
				d = observer
			case "closed pool":
				d.Pool.Close()
			case "development":
				_ = pinActor(t, d, "development", "admin")
				req := httptest.NewRequest(http.MethodGet, "http://localhost/", nil)
				req.RemoteAddr = "127.0.0.1:1234"
				auth.Auth{Pool: d.Pool, Development: true}.Protect(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { admin = r.Context() })).ServeHTTP(httptest.NewRecorder(), req)
				if auth.User(admin).ID != "development" {
					t.Fatal("development fixture")
				}
			default:
				if _, err = d.Pool.Exec(ctx, sql); err != nil {
					t.Fatal(err)
				}
			}
			other := p
			other.Version = "2.0.0"
			if got, err := d.CurrentReleasePin(admin, p.App, p.Version); err == nil || got != (ReleasePin{}) {
				t.Error("read")
			}
			if d.ReleasePinCurrent(admin, p) {
				t.Error("snapshot")
			}
			if d.ApproveReleasePin(admin, other) == nil {
				t.Error("approval")
			}
			if d.RenewReleasePin(admin, p, p.Expires.Add(time.Hour)) == nil {
				t.Error("renewal")
			}
			if d.RevokeReleasePin(admin, p) == nil {
				t.Error("revoke")
			}
			var unchanged bool
			if err := observer.Pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM trusted_release_pins)=1 AND NOT EXISTS(SELECT FROM release_pin_decisions)`).Scan(&unchanged); err != nil || !unchanged {
				t.Error("history changed")
			}
			fresh := pinActor(t, observer, "live", "admin")
			if !observer.ReleasePinCurrent(fresh, p) || observer.RevokeReleasePin(fresh, p) != nil {
				t.Error("fresh control")
			}
		})
	}
}

// Hold logout uncommitted. CurrentAdminSession sees the preceding live row,
// but the decision must wait for the exact session before it can commit.
func TestReleasePinLogoutDuringDecision(t *testing.T) {
	for _, operation := range []string{"approve", "renew", "revoke"} {
		t.Run(operation, func(t *testing.T) {
			ctx, url := isolatedPostgres(t)
			d, err := openPins(ctx, url)
			if err != nil {
				t.Fatal(err)
			}
			defer d.Pool.Close()
			admin := pinActor(t, d, "owner", "admin")
			p := fixturePin()
			public := base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{42}, 32))
			if _, err = d.Pool.Exec(ctx, `INSERT INTO publisher_keys(key_id,publisher_id,publisher_name,public_key,source,trusted) VALUES($1,'fixture','Fixture',$2,'synthetic',true)`, p.SignerKeyID, public); err != nil {
				t.Fatal(err)
			}
			if d.ApproveReleasePin(admin, p) != nil {
				t.Fatal("initial approval")
			}
			logout, err := d.Pool.Begin(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer logout.Rollback(ctx)
			if _, err = logout.Exec(ctx, "UPDATE sessions SET revoked_at=clock_timestamp() WHERE user_id='owner'"); err != nil {
				t.Fatal(err)
			}
			done := make(chan error, 1)
			go func() {
				switch operation {
				case "approve":
					other := p
					other.Version = "2.0.0"
					done <- d.ApproveReleasePin(admin, other)
				case "renew":
					done <- d.RenewReleasePin(admin, p, p.Expires.Add(time.Hour))
				case "revoke":
					done <- d.RevokeReleasePin(admin, p)
				}
			}()
			// Observe the lock dependency, never assume a delay means we hit the race.
			deadline := time.After(5 * time.Second)
			for {
				var waiting bool
				if err = logout.QueryRow(ctx, `SELECT EXISTS(SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid)))`).Scan(&waiting); err != nil {
					t.Fatal(err)
				}
				if waiting {
					break
				}
				select {
				case <-done:
					t.Fatal("decision did not wait for logout")
				case <-deadline:
					t.Fatal("session lock not reached")
				case <-time.After(10 * time.Millisecond):
				}
			}
			if err = logout.Commit(ctx); err != nil {
				t.Fatal(err)
			}
			if err = <-done; err != releasepins.ErrReleasePin {
				t.Fatal("stale decision")
			}
			var unchanged bool
			if err = d.Pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM trusted_release_pins)=1 AND NOT EXISTS(SELECT FROM release_pin_decisions)`).Scan(&unchanged); err != nil || !unchanged {
				t.Fatal("logout did not roll back decision")
			}
			fresh := pinSession(t, d, "owner", "admin", "replacement")
			if !d.ReleasePinCurrent(fresh, p) || d.ReleasePinCurrent(admin, p) {
				t.Fatal("wrong login confirmed")
			}
		})
	}
}
