package database

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"usecloudos/backend/internal/registry"
)

// InstallAttempt is internal. Never serialize the principal or the receipt.
type InstallAttempt struct {
	Actor, Subject, AppID, Digest, Attempt string
}
type reservationKey struct{}

// Reserve before Manager.Install. A repeated UUID never starts another install.
func (d *Database) ReserveInstall(ctx context.Context, a InstallAttempt) (context.Context, error) {
	if a.Actor == "" || a.Subject == "" {
		return nil, errors.New("missing install principal")
	}
	_, err := d.Pool.Exec(ctx, `INSERT INTO install_attempts(attempt,actor,subject,app_id,digest) VALUES($1,$2,$3,$4,$5)`, a.Attempt, a.Actor, a.Subject, a.AppID, a.Digest)
	if err != nil {
		return nil, err
	}
	return context.WithValue(ctx, reservationKey{}, a), nil
}

// Commit the receipt alongside the initial registry entry and its grants.
// A later runtime failure cannot erase registration or prove readiness.
func recordRegistration(ctx context.Context, tx pgx.Tx, app registry.Application) error {
	a, ok := ctx.Value(reservationKey{}).(InstallAttempt)
	if !ok || app.Status != "installed" {
		return nil
	}
	if app.Manifest.Metadata.ID != a.AppID || app.Digest != a.Digest {
		return errors.New("installation does not match reservation")
	}
	tag, err := tx.Exec(ctx, `UPDATE install_attempts SET registered_at=now()
 WHERE attempt=$1 AND actor=$2 AND subject=$3 AND app_id=$4 AND digest=$5 AND registered_at IS NULL`, a.Attempt, a.Actor, a.Subject, a.AppID, a.Digest)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return errors.New("missing install reservation")
	}
	return nil
}

func (d *Database) InstallRegistered(ctx context.Context, a InstallAttempt) (bool, error) {
	var registered bool
	err := d.Pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM install_attempts WHERE attempt=$1 AND actor=$2 AND subject=$3 AND app_id=$4 AND digest=$5 AND registered_at IS NOT NULL)`, a.Attempt, a.Actor, a.Subject, a.AppID, a.Digest).Scan(&registered)
	return registered, err
}
