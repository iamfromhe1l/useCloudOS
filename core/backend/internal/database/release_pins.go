package database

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
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/manifest"
)

// ReleasePin is an independent administrator expectation, never a catalog
// DTO, package inspection result or permission. Times use PostgreSQL precision.
type ReleasePin struct {
	App, Version                              string
	ArchiveSHA256, ContentSHA256, SignerKeyID string
	Expires                                   time.Time
}

var errReleasePin = errors.New("release approval unavailable")
var releaseHash = regexp.MustCompile(`^[0-9a-f]{64}$`)

func (ReleasePin) Format(s fmt.State, _ rune)   { fmt.Fprint(s, "[release pin]") }
func (ReleasePin) MarshalJSON() ([]byte, error) { return []byte("{}"), nil }
func (*ReleasePin) UnmarshalJSON([]byte) error  { return errReleasePin }

func releaseSelector(app, version string) bool {
	if !manifest.ValidID(app) || len(version) > 128 {
		return false
	}
	v, err := semver.StrictNewVersion(version)
	return err == nil && v.String() == version
}

func (p ReleasePin) valid() bool {
	return releaseSelector(p.App, p.Version) && releaseHash.MatchString(p.ArchiveSHA256) &&
		releaseHash.MatchString(p.ContentSHA256) && releaseHash.MatchString(p.SignerKeyID) &&
		!p.Expires.IsZero() && p.Expires.UTC().Year() <= 9999 && p.Expires.Equal(p.Expires.Truncate(time.Microsecond))
}

// Calls require a fresh Auth.Protect context. Recheck the account incarnation
// in the statement too. Session lifetime remains the auth owner's responsibility.
func (d *Database) releaseAdmin(ctx context.Context) (auth.Principal, bool) {
	if d == nil || d.Pool == nil || ctx == nil || ctx.Err() != nil {
		return auth.Principal{}, false
	}
	u := auth.User(ctx)
	return u, u.Role == "admin" && u.ID != "" && u.FamilySubject != ""
}

const pinAdmin = `WITH actor AS (
 SELECT family_subject FROM users WHERE id=$1 AND family_subject::text=$2
 AND role='admin' AND disabled_at IS NULL FOR SHARE
) `

// ApproveReleasePin records a deliberate decision. Never upsert, infer pins
// from packages, enroll publishers or re-arm expired or revoked releases.
func (d *Database) ApproveReleasePin(ctx context.Context, p ReleasePin) error {
	return d.recordPinDecision(ctx, p, pinAdmin+`
 INSERT INTO trusted_release_pins(app_id,version,archive_sha256,content_sha256,signer_key_id,expires_at,approved_by)
 SELECT $3,$4,$5,$6,$7,$8,family_subject FROM actor WHERE $8::timestamptz>clock_timestamp()
 ON CONFLICT DO NOTHING`)
}

// RevokeReleasePin requires the exact original decision. Publisher loss and
// expiry must not prevent the administrator from recording revocation.
func (d *Database) RevokeReleasePin(ctx context.Context, p ReleasePin) error {
	return d.recordPinDecision(ctx, p, pinAdmin+`
 INSERT INTO release_pin_revocations(app_id,version,revoked_by)
 SELECT app_id,version,family_subject FROM trusted_release_pins CROSS JOIN actor
 WHERE app_id=$3 AND version=$4 AND archive_sha256=$5 AND content_sha256=$6 AND signer_key_id=$7 AND expires_at=$8
 ON CONFLICT DO NOTHING`)
}

func (d *Database) recordPinDecision(ctx context.Context, p ReleasePin, statement string) error {
	u, ok := d.releaseAdmin(ctx)
	if !ok || !p.valid() {
		return errReleasePin
	}
	tag, err := d.Pool.Exec(ctx, statement, u.ID, u.FamilySubject, p.App, p.Version, p.ArchiveSHA256, p.ContentSHA256, p.SignerKeyID, p.Expires.UTC())
	if err != nil || tag.RowsAffected() != 1 {
		return errReleasePin
	}
	return nil
}

// CurrentReleasePin requires a currently trusted, unrevoked signing key.
// The archive reviewer must still verify the actual signature and compare
// the full signed publisher identity via ResolveTrust before returning evidence.
func (d *Database) CurrentReleasePin(ctx context.Context, app, version string) (ReleasePin, error) {
	u, ok := d.releaseAdmin(ctx)
	if !ok || !releaseSelector(app, version) {
		return ReleasePin{}, errReleasePin
	}
	rows, err := d.Pool.Query(ctx, `
 SELECT p.app_id,p.version,p.archive_sha256,p.content_sha256,p.signer_key_id,p.expires_at,k.public_key
 FROM trusted_release_pins p JOIN publisher_keys k ON k.key_id=p.signer_key_id
 JOIN users u ON u.id=$1 AND u.family_subject::text=$2 AND u.role='admin' AND u.disabled_at IS NULL
 WHERE p.app_id=$3 AND p.version=$4 AND p.approved_at<=clock_timestamp() AND p.expires_at>clock_timestamp()
 AND k.trusted AND k.revoked_at IS NULL AND length(k.publisher_id) BETWEEN 1 AND 100 AND length(k.publisher_name) BETWEEN 1 AND 100
 AND octet_length(k.public_key)=44
 AND NOT EXISTS (SELECT FROM release_pin_revocations r WHERE (r.app_id,r.version)=(p.app_id,p.version))
 LIMIT 2`, u.ID, u.FamilySubject, app, version)
	if err != nil {
		return ReleasePin{}, errReleasePin
	}
	var public string
	p, err := pgx.CollectExactlyOneRow(rows, func(row pgx.CollectableRow) (ReleasePin, error) {
		var p ReleasePin
		err := row.Scan(&p.App, &p.Version, &p.ArchiveSHA256, &p.ContentSHA256, &p.SignerKeyID, &p.Expires, &public)
		return p, err
	})
	if err != nil || ctx.Err() != nil || p.App != app || p.Version != version || !p.valid() {
		return ReleasePin{}, errReleasePin
	}
	key, err := base64.StdEncoding.Strict().DecodeString(public)
	if err != nil || len(key) != ed25519.PublicKeySize || base64.StdEncoding.EncodeToString(key) != public || apppackage.Fingerprint(key) != p.SignerKeyID {
		return ReleasePin{}, errReleasePin
	}
	p.Expires = p.Expires.UTC()
	return p, nil
}
