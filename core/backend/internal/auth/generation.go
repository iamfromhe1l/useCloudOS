package auth

import (
	"context"
	"fmt"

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
	var none SessionGeneration
	if ctx == nil || ctx.Err() != nil || a.Pool == nil {
		return none, false
	}
	proof, ok := ctx.Value(sessionKey{}).(sessionProof)
	if !ok || proof.pool != a.Pool || proof.principal != User(ctx) || proof.principal.Role != "admin" ||
		!proof.generation.Valid || proof.generation.Bytes == ([16]byte{}) {
		return none, false
	}
	var valid bool
	err := a.Pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1`+liveSession+`
 AND s.generation=$1 AND u.id=$2 AND u.role='admin' AND u.family_subject::text=$3)`,
		proof.generation, proof.principal.ID, proof.principal.FamilySubject).Scan(&valid)
	if err != nil || !valid || ctx.Err() != nil {
		return none, false
	}
	return SessionGeneration{proof.generation.Bytes}, true
}
