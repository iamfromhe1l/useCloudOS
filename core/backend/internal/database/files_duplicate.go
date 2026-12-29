package database

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"usecloudos/backend/internal/registry"
)

// FilesDuplicateSnapshot is one statement snapshot after ProtectedFilesReader.
// Pin the three rows' xmin values across this short request as well as the
// decoded record. Re-grant or re-install during staging must also invalidate
// the read. Session last_seen updates by concurrent requests are harmless.
func (d *Database) FilesDuplicateSnapshot(ctx context.Context, id, username, role, subject string, generation [16]byte) (registry.Application, [3]string, time.Time, error) {
	var raw []byte
	var revision [3]string
	var until time.Time
	err := d.Pool.QueryRow(ctx, `SELECT a.record,a.xmin::text,p.xmin::text,k.xmin::text,
 LEAST(s.expires_at,s.last_seen_at+interval '12 hours')
 FROM installed_apps a
 JOIN app_permissions p ON p.app_id=a.id AND p.permission='storage.shared.read' AND p.granted
 JOIN publisher_keys k ON k.key_id=a.record->>'publisherKey' AND k.trusted AND k.revoked_at IS NULL
 JOIN sessions s ON s.generation=$1
 JOIN users u ON u.id=s.user_id
 WHERE a.id='files' AND u.id=$2 AND u.username=$3 AND u.role=$4 AND u.family_subject::text=$5
 AND u.disabled_at IS NULL AND s.revoked_at IS NULL
 AND s.expires_at>now() AND s.last_seen_at>now()-interval '12 hours'`,
		pgtype.UUID{Bytes: generation, Valid: true}, id, username, role, subject).Scan(&raw, &revision[0], &revision[1], &revision[2], &until)
	if err != nil {
		return registry.Application{}, [3]string{}, time.Time{}, err
	}
	app, err := decode(raw)
	return app, revision, until, err
}
