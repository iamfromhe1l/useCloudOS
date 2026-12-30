package platform

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"
	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/gateway"
	"usecloudos/backend/internal/registry"
)

type impactApp struct {
	ID      string `json:"id"`
	Version string `json:"version"`
	Status  string `json:"status"`
	Stop    string `json:"stop,omitempty"`
}
type publisherImpact struct {
	Key       string      `json:"keyId"`
	Publisher string      `json:"publisherId"`
	Name      string      `json:"name"`
	Revision  string      `json:"revision"`
	Apps      []impactApp `json:"apps"`
	Saved     bool        `json:"saved"`
}

// Use a distinct target so an old server cannot silently ignore If-Match and
// execute its unconditional legacy DELETE. Both paths use the same admin policy.
func (h HTTP) publisherImpact(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !admin(w, r) {
		return
	}
	key := r.PathValue("id")
	commit := r.Method == http.MethodDelete
	tags := r.Header.Values("If-Match")
	if (!commit && r.Method != http.MethodGet) || len(key) != 64 || r.URL.EscapedPath() != "/api/v1/publishers/"+key+"/impact" || r.URL.RawQuery != "" || r.URL.ForceQuery || r.ContentLength != 0 || len(r.TransferEncoding) != 0 || (commit && len(tags) != 1) || (!commit && len(tags) != 0) {
		gateway.Error(w, 400, "INVALID_REVIEW", "Invalid publisher review")
		return
	}
	ctx := r.Context()
	generation, deadline, ok := h.Auth.CurrentAdminSessionDeadline(ctx)
	live := func() bool {
		current, end, valid := h.Auth.CurrentAdminSessionDeadline(ctx)
		now := time.Now()
		return valid && current == generation && now.Before(deadline) && now.Before(end) && ctx.Err() == nil
	}
	denied := errors.New("session unavailable")
	changed := errors.New("review changed")
	if !ok || !time.Now().Before(deadline) {
		gateway.Error(w, 403, "DENIED", "Administrator session required")
		return
	}
	var result publisherImpact
	var targets []registry.Application
	err := h.Manager.ReviewPublisher(ctx, key, func(apps []registry.Application) error {
		var p database.Publisher
		err := h.Database.Pool.QueryRow(ctx, "SELECT publisher_id,publisher_name,public_key,trusted,revoked_at IS NOT NULL FROM publisher_keys WHERE key_id=$1", key).Scan(&p.PublisherID, &p.Name, &p.PublicKey, &p.Trusted, &p.Revoked)
		if err != nil {
			return err
		}
		raw, err := base64.StdEncoding.DecodeString(p.PublicKey)
		if err != nil || len(raw) != 32 || apppackage.Fingerprint(raw) != key || p.Revoked {
			return changed
		}
		sort.Slice(apps, func(i, j int) bool { return apps[i].Manifest.Metadata.ID < apps[j].Manifest.Metadata.ID })
		result = publisherImpact{Key: key, Publisher: p.PublisherID, Name: p.Name, Apps: make([]impactApp, 0, len(apps))}
		// Bind confirmation to the live session, key, persisted state and exact
		// installation revisions. No session identifier or installation path on wire.
		hash := sha256.New()
		enc := json.NewEncoder(hash)
		if err := enc.Encode([]any{generation.Bytes(), key, p}); err != nil {
			return err
		}
		for _, app := range apps {
			meta := app.Manifest.Metadata
			row := impactApp{ID: meta.ID, Version: meta.Version, Status: app.Status}
			if err := enc.Encode([]any{row, app.Snapshot(), app.InstalledAt, app.ContentDigest, app.InstallPath}); err != nil {
				return err
			}
			result.Apps = append(result.Apps, row)
		}
		result.Revision = hex.EncodeToString(hash.Sum(nil))
		if !commit {
			return nil
		}
		if tags[0] != "\""+result.Revision+"\"" {
			return changed
		}
		if h.Auth.Pool != h.Database.Pool {
			return denied
		}
		tx, err := h.Database.Pool.Begin(ctx)
		if err != nil {
			return err
		}
		defer tx.Rollback(ctx)
		// Wait for the publisher first. Never wait for an account lock while
		// holding it. Lock the original session and subject through commit.
		var locked string
		if err = tx.QueryRow(ctx, "SELECT key_id FROM publisher_keys WHERE key_id=$1 FOR UPDATE", key).Scan(&locked); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return changed
			}
			return err
		}
		actor := auth.User(ctx)
		var end time.Time
		err = tx.QueryRow(ctx, `SELECT least(s.expires_at,s.last_seen_at+interval '12 hours')
 FROM sessions s JOIN users u ON u.id=s.user_id
 WHERE s.generation=$1 AND s.revoked_at IS NULL AND u.id=$2 AND u.role='admin'
 AND u.family_subject::text=$3 AND u.disabled_at IS NULL
 FOR SHARE OF s,u NOWAIT`, generation.Bytes(), actor.ID, actor.FamilySubject).Scan(&end)
		if errors.Is(err, pgx.ErrNoRows) {
			return denied
		}
		if err != nil {
			return err
		}
		if !time.Now().Before(deadline) || !time.Now().Before(end) {
			return denied
		}
		tag, err := tx.Exec(ctx, `UPDATE publisher_keys SET trusted=false,revoked_at=clock_timestamp()
 WHERE key_id=$1 AND revoked_at IS NULL AND public_key=$2 AND trusted=$3 AND publisher_id=$4 AND publisher_name=$5 AND clock_timestamp()<$6`, key, p.PublicKey, p.Trusted, p.PublisherID, p.Name, end)
		if err != nil {
			return err
		}
		if tag.RowsAffected() != 1 {
			return changed
		}
		if err := tx.Commit(ctx); err != nil {
			return err
		}
		result.Saved = true
		targets = apps
		return nil
	})
	if err != nil {
		switch err {
		case denied:
			gateway.Error(w, 403, "DENIED", "Administrator session required")
		case changed:
			gateway.Error(w, 409, "REVIEW_CHANGED", "Review the current publisher again")
		default:
			gateway.Error(w, 503, "REVIEW_UNAVAILABLE", "Publisher review unavailable")
		}
		return
	}
	if result.Saved {
		h.Auth.Audit(r, "publisher.revoked", key, "success")
		for i, target := range targets {
			result.Apps[i].Stop = h.Manager.StopReviewed(ctx, target)
		}
	}
	if !live() {
		gateway.Error(w, 403, "DENIED", "Administrator session required")
		return
	}
	JSON(w, 200, result)
}
