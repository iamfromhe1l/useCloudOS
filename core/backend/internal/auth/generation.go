package auth

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const liveSession = ` FROM sessions s JOIN users u ON u.id=s.user_id
 WHERE s.expires_at>now() AND s.revoked_at IS NULL
 AND s.last_seen_at>now()-interval '12 hours' AND u.disabled_at IS NULL`

type sessionKey struct{}
type sessionProof struct {
	pool       *pgxpool.Pool
	principal  Principal
	generation pgtype.UUID
}

func (sessionProof) String() string             { return "[protected session]" }
func (sessionProof) Format(s fmt.State, _ rune) { fmt.Fprint(s, "[protected session]") }

// SessionGeneration is only a correlation value for an internal server pin.
// It cannot authenticate a caller. Keep Bytes out of wire types and logs.
type SessionGeneration struct{ id [16]byte }

func (g SessionGeneration) Bytes() [16]byte          { return g.id }
func (SessionGeneration) Format(s fmt.State, _ rune) { fmt.Fprint(s, "[session generation]") }

// CurrentAdminSession rechecks the exact row selected by Protect. Call before
// and after review and require equal generations. Never refresh idle time here.
func (a Auth) CurrentAdminSession(ctx context.Context) (SessionGeneration, bool) {
	g, _, ok := a.CurrentAdminSessionDeadline(ctx)
	return g, ok
}

// CurrentAdminSessionDeadline returns the server-only deadline from the same
// snapshot as the proof. SQL now() can predate completion of a blocking read.
// Check the deadline again immediately before emitting a positive review.
func (a Auth) CurrentAdminSessionDeadline(ctx context.Context) (SessionGeneration, time.Time, bool) {
	var none SessionGeneration
	if ctx == nil || ctx.Err() != nil || a.Pool == nil {
		return none, time.Time{}, false
	}
	proof, ok := ctx.Value(sessionKey{}).(sessionProof)
	if !ok || proof.pool != a.Pool || proof.principal != User(ctx) || proof.principal.Role != "admin" ||
		!proof.generation.Valid || proof.generation.Bytes == ([16]byte{}) {
		return none, time.Time{}, false
	}
	var deadline time.Time
	err := a.Pool.QueryRow(ctx, `SELECT LEAST(s.expires_at,s.last_seen_at+interval '12 hours')`+liveSession+`
 AND s.generation=$1 AND u.id=$2 AND u.role='admin' AND u.family_subject::text=$3`,
		proof.generation, proof.principal.ID, proof.principal.FamilySubject).Scan(&deadline)
	if err != nil || deadline.IsZero() || ctx.Err() != nil {
		return none, time.Time{}, false
	}
	return SessionGeneration{proof.generation.Bytes}, deadline, true
}
