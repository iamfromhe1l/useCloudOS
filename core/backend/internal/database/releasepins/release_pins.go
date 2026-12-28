package releasepins

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"fmt"
	"regexp"
	"time"

	"github.com/Masterminds/semver/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/manifest"
)

type Registry struct{ Pool *pgxpool.Pool }

// ReleasePin is an independent administrator expectation, never a catalog
// DTO, package inspection result or permission. Times use PostgreSQL precision.
type ReleasePin struct {
	Revision                                  int64 // Zero for the initial approval.
	App, Version                              string
	ArchiveSHA256, ContentSHA256, SignerKeyID string
	Expires                                   time.Time
}

var ErrReleasePin = errors.New("release approval unavailable")
var releaseHash = regexp.MustCompile(`^[0-9a-f]{64}$`)

func (ReleasePin) Format(s fmt.State, _ rune)   { fmt.Fprint(s, "[release pin]") }
func (ReleasePin) MarshalJSON() ([]byte, error) { return []byte("{}"), nil }
func (*ReleasePin) UnmarshalJSON([]byte) error  { return ErrReleasePin }

func releaseSelector(app, version string) bool {
	if !manifest.ValidID(app) || len(version) > 128 {
		return false
	}
	v, err := semver.StrictNewVersion(version)
	return err == nil && v.String() == version
}

func (p ReleasePin) Valid() bool {
	return p.Revision >= 0 && releaseSelector(p.App, p.Version) && releaseHash.MatchString(p.ArchiveSHA256) &&
		releaseHash.MatchString(p.ContentSHA256) && releaseHash.MatchString(p.SignerKeyID) &&
		!p.Expires.IsZero() && p.Expires.UTC().Year() <= 9999 && p.Expires.Equal(p.Expires.Truncate(time.Microsecond))
}

// CurrentAdminSession verifies the protected context, pool and exact login.
func (d *Registry) releaseAdmin(ctx context.Context) (auth.SessionGeneration, bool) {
	if d == nil || d.Pool == nil || ctx == nil || ctx.Err() != nil {
		return auth.SessionGeneration{}, false
	}
	return (auth.Auth{Pool: d.Pool}).CurrentAdminSession(ctx)
}

// Last operation before commit. The actor CTE already locks the current
// account. Lock the same session through commit too: an earlier logout or
// rotation wins and rolls back this decision, a later one waits. Check the
// liveSession time bounds with wall time AFTER lock waits, not tx start.
// Never acquire another pool connection while holding this transaction.
func commitDecision(ctx context.Context, tx pgx.Tx, generation auth.SessionGeneration) error {
	var live bool
	err := tx.QueryRow(ctx, `
 WITH locked AS MATERIALIZED (
   SELECT expires_at,last_seen_at FROM sessions
   WHERE generation=$1 AND user_id=$2 AND revoked_at IS NULL FOR SHARE
 )
 SELECT expires_at>clock_timestamp() AND last_seen_at>clock_timestamp()-interval '12 hours' FROM locked`,
		generation.Bytes(), auth.User(ctx).ID).Scan(&live)
	if err != nil || !live || ctx.Err() != nil || tx.Commit(ctx) != nil {
		return ErrReleasePin
	}
	return nil
}

const pinAdmin = `WITH actor AS (
 SELECT family_subject FROM users WHERE id=$1 AND family_subject::text=$2
 AND role='admin' AND disabled_at IS NULL FOR SHARE
) `

// ApproveReleasePin records a deliberate decision. Never upsert, infer pins
// from packages, enroll publishers or re-arm expired or revoked releases.
func (d *Registry) ApproveReleasePin(ctx context.Context, p ReleasePin) error {
	generation, ok := d.releaseAdmin(ctx)
	if !ok || !p.Valid() || p.Revision != 0 {
		return ErrReleasePin
	}
	tx, err := d.Pool.Begin(ctx)
	if err != nil {
		return ErrReleasePin
	}
	defer tx.Rollback(ctx)
	u := auth.User(ctx)
	tag, err := tx.Exec(ctx, pinAdmin+`
 INSERT INTO trusted_release_pins(app_id,version,archive_sha256,content_sha256,signer_key_id,expires_at,approved_by)
 SELECT $3,$4,$5,$6,$7,$8,family_subject FROM actor WHERE $8::timestamptz>clock_timestamp()
 ON CONFLICT DO NOTHING`, u.ID, u.FamilySubject, p.App, p.Version, p.ArchiveSHA256, p.ContentSHA256, p.SignerKeyID, p.Expires.UTC())
	if err != nil || tag.RowsAffected() != 1 {
		return ErrReleasePin
	}
	return commitDecision(ctx, tx, generation)
}

// RevokeReleasePin consumes the exact latest revision even after expiry or
// loss of publisher trust. A stale request must never revoke a newer decision.
func (d *Registry) RevokeReleasePin(ctx context.Context, p ReleasePin) error {
	return d.appendPinDecision(ctx, p, nil)
}

// RenewReleasePin extends only the deadline, never the original binding.
// The expected revision and previous expiry are part of the compare-and-swap.
func (d *Registry) RenewReleasePin(ctx context.Context, p ReleasePin, until time.Time) error {
	next := p
	next.Expires = until.UTC()
	if !next.Valid() || !next.Expires.After(p.Expires) {
		return ErrReleasePin
	}
	return d.appendPinDecision(ctx, p, &next.Expires)
}

const trustedPinSigner = `k.trusted AND k.revoked_at IS NULL AND length(k.publisher_id) BETWEEN 1 AND 100
 AND length(k.publisher_name) BETWEEN 1 AND 100 AND octet_length(k.public_key)=44`

func pinSignerMatches(public, keyID string) bool {
	key, err := base64.StdEncoding.Strict().DecodeString(public)
	return err == nil && len(key) == ed25519.PublicKeySize && base64.StdEncoding.EncodeToString(key) == public && apppackage.Fingerprint(key) == keyID
}

func (d *Registry) appendPinDecision(ctx context.Context, p ReleasePin, until *time.Time) error {
	generation, ok := d.releaseAdmin(ctx)
	if !ok || !p.Valid() {
		return ErrReleasePin
	}
	tx, err := d.Pool.Begin(ctx)
	if err != nil {
		return ErrReleasePin
	}
	defer tx.Rollback(ctx)
	if until != nil {
		// Hold trust stable through the insert. Revocation never needs this lock.
		var public string
		err = tx.QueryRow(ctx, `SELECT k.public_key FROM publisher_keys k WHERE k.key_id=$1 AND `+trustedPinSigner+` FOR SHARE`, p.SignerKeyID).Scan(&public)
		if err != nil || !pinSignerMatches(public, p.SignerKeyID) {
			return ErrReleasePin
		}
	}
	u := auth.User(ctx)
	// Two readers of the same head contend for the same unique successor.
	// A loser returns a conflict without retrying against a different head.
	tag, err := tx.Exec(ctx, pinAdmin+`
 INSERT INTO release_pin_decisions(app_id,version,revision,decided_by,expires_at)
 SELECT app_id,version,revision+1,family_subject,$10 FROM release_pin_heads CROSS JOIN actor
 WHERE app_id=$3 AND version=$4 AND archive_sha256=$5 AND content_sha256=$6 AND signer_key_id=$7
 AND expires_at=$8 AND revision=$9
 AND ($10::timestamptz IS NULL OR ($10>expires_at AND $10>clock_timestamp()))
 ON CONFLICT DO NOTHING`, u.ID, u.FamilySubject, p.App, p.Version, p.ArchiveSHA256, p.ContentSHA256, p.SignerKeyID, p.Expires.UTC(), p.Revision, until)
	if err != nil || tag.RowsAffected() != 1 {
		return ErrReleasePin
	}
	return commitDecision(ctx, tx, generation)
}

// CurrentReleasePin requires a currently trusted, unrevoked signing key.
// The archive reviewer must still verify the actual signature and compare
// the full signed publisher identity via ResolveTrust before returning evidence.
func (d *Registry) CurrentReleasePin(ctx context.Context, app, version string) (ReleasePin, error) {
	generation, ok := d.releaseAdmin(ctx)
	if !ok || !releaseSelector(app, version) {
		return ReleasePin{}, ErrReleasePin
	}
	u := auth.User(ctx)
	rows, err := d.Pool.Query(ctx, `
 SELECT p.app_id,p.version,p.archive_sha256,p.content_sha256,p.signer_key_id,p.expires_at,p.revision,k.public_key
 FROM release_pin_heads p JOIN publisher_keys k ON k.key_id=p.signer_key_id
 JOIN users u ON u.id=$1 AND u.family_subject::text=$2 AND u.role='admin' AND u.disabled_at IS NULL
 WHERE p.app_id=$3 AND p.version=$4 AND p.expires_at>clock_timestamp()
 AND `+trustedPinSigner+`
 LIMIT 2`, u.ID, u.FamilySubject, app, version)
	if err != nil {
		return ReleasePin{}, ErrReleasePin
	}
	var public string
	p, err := pgx.CollectExactlyOneRow(rows, func(row pgx.CollectableRow) (ReleasePin, error) {
		var p ReleasePin
		err := row.Scan(&p.App, &p.Version, &p.ArchiveSHA256, &p.ContentSHA256, &p.SignerKeyID, &p.Expires, &p.Revision, &public)
		return p, err
	})
	if err != nil || ctx.Err() != nil || p.App != app || p.Version != version || !p.Valid() {
		return ReleasePin{}, ErrReleasePin
	}
	if !pinSignerMatches(public, p.SignerKeyID) {
		return ReleasePin{}, ErrReleasePin
	}
	if current, valid := d.releaseAdmin(ctx); !valid || current != generation {
		return ReleasePin{}, ErrReleasePin
	}
	p.Expires = p.Expires.UTC()
	return p, nil
}

// ReleasePinCurrent rechecks the complete snapshot held for one Store read.
// Comparing only min(session expiry, pin expiry) can hide a renewal.
func (d *Registry) ReleasePinCurrent(ctx context.Context, snapshot ReleasePin) bool {
	current, err := d.CurrentReleasePin(ctx, snapshot.App, snapshot.Version)
	snapshot.Expires = snapshot.Expires.UTC()
	return err == nil && current == snapshot
}
