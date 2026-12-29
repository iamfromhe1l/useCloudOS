package auth

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

// ProtectedFilesReader binds the original Protect principal to the database
// used for FilesDuplicateSnapshot. This correlation value alone is never a
// live authorization. Development and caller-constructed identities lack it.
func ProtectedFilesReader(ctx context.Context, pool *pgxpool.Pool) (SessionGeneration, bool) {
	if ctx == nil || ctx.Err() != nil || pool == nil {
		return SessionGeneration{}, false
	}
	proof, ok := ctx.Value(sessionKey{}).(sessionProof)
	if !ok || proof.pool != pool || proof.principal != User(ctx) || !Allowed(proof.principal, "storage.shared.read") ||
		!proof.generation.Valid || proof.generation.Bytes == ([16]byte{}) {
		return SessionGeneration{}, false
	}
	return SessionGeneration{proof.generation.Bytes}, true
}
