package auth

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrHouseholdAccountUnavailable = errors.New("household account unavailable")

const householdLimit = 256

// HouseholdCandidate is for the authorized household-management UI only.
// It contains no credentials, session data or internal generation.
type HouseholdCandidate struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Member bool   `json:"member"`
}

type HouseholdRepository interface {
	FamilyDirectory
	Administrator(context.Context, string) (bool, error)
	Candidates(context.Context) ([]HouseholdCandidate, error)
	Enroll(context.Context, string) error
	Exclude(context.Context, string) error
}

type PostgresHousehold struct{ Pool *pgxpool.Pool }

func (s PostgresHousehold) Administrator(ctx context.Context, id string) (bool, error) {
	if s.Pool == nil {
		return false, ErrFamilyIdentityUnavailable
	}
	var authorized bool
	if err := s.Pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND disabled_at IS NULL AND role='admin')`, id).Scan(&authorized); err != nil {
		return false, ErrFamilyIdentityUnavailable
	}
	return authorized, nil
}

func (s PostgresHousehold) Candidates(ctx context.Context) ([]HouseholdCandidate, error) {
	if s.Pool == nil {
		return nil, ErrFamilyIdentityUnavailable
	}
	rows, err := s.Pool.Query(ctx, `SELECT u.id,u.username,(m.user_id IS NOT NULL)
		FROM users u LEFT JOIN household_memberships m ON m.user_id=u.id
		WHERE u.disabled_at IS NULL ORDER BY u.username,u.id LIMIT 257`)
	if err != nil {
		return nil, ErrFamilyIdentityUnavailable
	}
	defer rows.Close()
	result := []HouseholdCandidate{}
	for rows.Next() {
		var candidate HouseholdCandidate
		if rows.Scan(&candidate.ID, &candidate.Name, &candidate.Member) != nil {
			return nil, ErrFamilyIdentityUnavailable
		}
		result = append(result, candidate)
	}
	if rows.Err() != nil || len(result) > householdLimit {
		return nil, ErrFamilyIdentityUnavailable
	}
	return result, nil
}

// EligibleMembers is the authoritative Core directory supplied to the
// family-specific integration. No implicit enrollment or role-derived access.
func (s PostgresHousehold) EligibleMembers(ctx context.Context) ([]FamilyMember, error) {
	if s.Pool == nil {
		return nil, ErrFamilyIdentityUnavailable
	}
	rows, err := s.Pool.Query(ctx, `SELECT u.id,u.family_subject::text,u.username,m.generation
		FROM household_memberships m JOIN users u ON u.id=m.user_id
		WHERE u.disabled_at IS NULL ORDER BY u.id LIMIT 257`)
	if err != nil {
		return nil, ErrFamilyIdentityUnavailable
	}
	defer rows.Close()
	result := []FamilyMember{}
	for rows.Next() {
		var member FamilyMember
		if rows.Scan(&member.ID, &member.Subject, &member.DisplayName, &member.Generation) != nil {
			return nil, ErrFamilyIdentityUnavailable
		}
		result = append(result, member)
	}
	if rows.Err() != nil || len(result) > householdLimit {
		return nil, ErrFamilyIdentityUnavailable
	}
	return result, nil
}

func (s PostgresHousehold) Enroll(ctx context.Context, id string) error {
	if s.Pool == nil {
		return ErrFamilyIdentityUnavailable
	}
	var nonce [32]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return ErrFamilyIdentityUnavailable
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return ErrFamilyIdentityUnavailable
	}
	defer tx.Rollback(ctx)
	// Serialize explicit enrollment with other enrollment operations and
	// with ordinary account lifecycle changes via the account row.
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(7265402)`); err != nil {
		return ErrFamilyIdentityUnavailable
	}
	var account string
	err = tx.QueryRow(ctx, `SELECT id FROM users WHERE id=$1 AND disabled_at IS NULL FOR UPDATE`, id).Scan(&account)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrHouseholdAccountUnavailable
	}
	if err != nil {
		return ErrFamilyIdentityUnavailable
	}
	var already bool
	if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM household_memberships WHERE user_id=$1)`, account).Scan(&already); err != nil {
		return ErrFamilyIdentityUnavailable
	}
	if !already {
		var count int
		if err = tx.QueryRow(ctx, `SELECT count(*) FROM household_memberships`).Scan(&count); err != nil || count >= householdLimit {
			return ErrFamilyIdentityUnavailable
		}
		if _, err = tx.Exec(ctx, `INSERT INTO household_memberships(user_id,generation) VALUES($1,$2)`, account, hex.EncodeToString(nonce[:])); err != nil {
			return ErrFamilyIdentityUnavailable
		}
	}
	// Repeating an existing explicit enrollment is idempotent. Only a
	// subsequent enrollment after retirement obtains a new generation.
	if err = tx.Commit(ctx); err != nil {
		return ErrFamilyIdentityUnavailable
	}
	return nil
}

func (s PostgresHousehold) Exclude(ctx context.Context, id string) error {
	if s.Pool == nil {
		return ErrFamilyIdentityUnavailable
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return ErrFamilyIdentityUnavailable
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(7265402)`); err != nil {
		return ErrFamilyIdentityUnavailable
	}
	if _, err = tx.Exec(ctx, `DELETE FROM household_memberships WHERE user_id=$1`, id); err != nil {
		return ErrFamilyIdentityUnavailable
	}
	if err = tx.Commit(ctx); err != nil {
		return ErrFamilyIdentityUnavailable
	}
	return nil
}

// HouseholdManagement is mounted behind Auth.Protect. It uses the existing
// platform administrator authority; it changes neither account roles nor
// app grants and never operates on Files documents.
type HouseholdManagement struct {
	Repository HouseholdRepository
	Audit      func(*http.Request, string, string, string)
}

func householdJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func householdError(w http.ResponseWriter, status int, code, message string) {
	householdJSON(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}

func (h HouseholdManagement) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/family/members", func(w http.ResponseWriter, r *http.Request) {
		candidates, err := h.Repository.Candidates(r.Context())
		if err != nil {
			householdError(w, 503, "FAMILY_UNAVAILABLE", "Household membership unavailable")
			return
		}
		householdJSON(w, 200, map[string]any{"accounts": candidates})
	})
	change := func(enroll bool) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			id := r.PathValue("id")
			if id == "" || len(id) > 256 || strings.TrimSpace(id) != id {
				householdError(w, 400, "INVALID_MEMBER", "Choose an existing account")
				return
			}
			var err error
			action := "family.member.excluded"
			if enroll {
				action = "family.member.enrolled"
				err = h.Repository.Enroll(r.Context(), id)
			} else {
				err = h.Repository.Exclude(r.Context(), id)
			}
			if err != nil {
				if h.Audit != nil {
					h.Audit(r, action, id, "failed")
				}
				if errors.Is(err, ErrHouseholdAccountUnavailable) {
					householdError(w, 404, "ACCOUNT_UNAVAILABLE", "Account unavailable")
					return
				}
				householdError(w, 503, "FAMILY_UNAVAILABLE", "Household membership unavailable")
				return
			}
			if h.Audit != nil {
				h.Audit(r, action, id, "success")
			}
			w.Header().Set("Cache-Control", "no-store")
			w.WriteHeader(204)
		}
	}
	mux.HandleFunc("PUT /api/v1/family/members/{id}", change(true))
	mux.HandleFunc("DELETE /api/v1/family/members/{id}", change(false))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		principal := User(r.Context())
		if principal.ID == "" || principal.Role != "admin" {
			householdError(w, 403, "PERMISSION_DENIED", "Administrator permission required")
			return
		}
		if h.Repository == nil {
			householdError(w, 503, "FAMILY_UNAVAILABLE", "Household membership unavailable")
			return
		}
		authorized, err := h.Repository.Administrator(r.Context(), principal.ID)
		if err != nil {
			householdError(w, 503, "FAMILY_UNAVAILABLE", "Household membership unavailable")
			return
		}
		if !authorized {
			householdError(w, 403, "PERMISSION_DENIED", "Administrator permission required")
			return
		}
		mux.ServeHTTP(w, r)
	})
}
