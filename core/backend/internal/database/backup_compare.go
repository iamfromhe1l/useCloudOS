package database

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"usecloudos/backend/internal/registry"
)

// BackupComparisonSnapshot reads the registry row, publisher trust and the
// protected admin session in one PostgreSQL statement snapshot. The caller
// must first obtain the generation from CurrentAdminSessionDeadline.
func (d *Database) BackupComparisonSnapshot(ctx context.Context, actor, subject string, generation [16]byte) (registry.Application, time.Time, error) {
	var raw []byte
	var deadline time.Time
	err := d.Pool.QueryRow(ctx, `SELECT a.record, LEAST(s.expires_at,s.last_seen_at+interval '12 hours')
 FROM installed_apps a
 JOIN publisher_keys k ON k.key_id=a.record->>'publisherKey'
 JOIN sessions s ON s.generation=$1
 JOIN users u ON u.id=s.user_id
 WHERE a.id='backup' AND k.trusted AND k.revoked_at IS NULL
 AND u.id=$2 AND u.family_subject::text=$3 AND u.role='admin' AND u.disabled_at IS NULL
 AND s.revoked_at IS NULL AND s.expires_at>now() AND s.last_seen_at>now()-interval '12 hours'`,
		pgtype.UUID{Bytes: generation, Valid: true}, actor, subject).Scan(&raw, &deadline)
	if err != nil {
		return registry.Application{}, time.Time{}, err
	}
	app, err := decode(raw)
	return app, deadline, err
}
