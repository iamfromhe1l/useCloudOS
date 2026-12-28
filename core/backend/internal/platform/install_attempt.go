package platform

import (
	"context"
	"log/slog"
	"net/http"
	"regexp"
	"time"

	"usecloudos/backend/internal/apppackage"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/gateway"
	"usecloudos/backend/internal/manifest"
)

var packageDigest = regexp.MustCompile("^[0-9a-f]{64}$")

func installIdentity(r *http.Request, id, attempt string) (database.InstallAttempt, bool) {
	user := auth.User(r.Context())
	q := r.URL.Query()
	digest := q.Get("digest")
	a := database.InstallAttempt{Actor: user.ID, Subject: user.FamilySubject, AppID: id, Digest: digest, Attempt: attempt}
	return a, manifest.ValidID(id) && updateAttemptID.MatchString(attempt) && len(q["digest"]) == 1 && packageDigest.MatchString(digest)
}

func (h HTTP) installAttempt(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !admin(w, r) {
		return
	}
	a, valid := installIdentity(r, r.PathValue("id"), r.PathValue("attempt"))
	if !valid {
		gateway.Error(w, 400, "INVALID_INSTALL_ATTEMPT", "Invalid installation reference")
		return
	}
	result, err := h.Database.InstallResult(r.Context(), a)
	if err != nil {
		gateway.Error(w, 503, "INSTALL_HISTORY_UNAVAILABLE", "Installation record unavailable")
		return
	}
	JSON(w, 200, map[string]string{"result": result})
}

func (h HTTP) completeInstall(w http.ResponseWriter, r *http.Request, p *apppackage.Package, local bool) {
	q := r.URL.Query()
	consent := q.Get("confirm") == "1"
	ctx := r.Context()
	var reservation *database.InstallAttempt
	if q.Has("attempt") {
		a, valid := installIdentity(r, p.Manifest.Metadata.ID, q.Get("attempt"))
		if !valid || len(q["attempt"]) != 1 || a.Digest != p.Digest || !consent {
			gateway.Error(w, 400, "INVALID_INSTALL_ATTEMPT", "Review the package before confirming")
			return
		}
		reservation = &a
		var err error
		ctx, err = h.Database.ReserveInstall(ctx, a)
		if err != nil {
			gateway.Error(w, 503, "INSTALL_ATTEMPT_UNAVAILABLE", "Installation reference unavailable")
			return
		}
	}
	app, err := h.Manager.Install(ctx, p, consent)
	if err != nil {
		if reservation != nil {
			final, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
			defer cancel()
			if e := h.Database.RejectInstall(final, *reservation); e != nil {
				slog.Error("Install result unavailable")
			}
		}
		slog.ErrorContext(r.Context(), "Application install failed", "error", err)
		gateway.Error(w, 409, "INSTALL_FAILED", "Application install failed. Check package trust, duplicates and platform logs.")
		return
	}
	if local {
		h.Auth.Audit(r, "app.install", app.Manifest.Metadata.ID, "success")
	}
	JSON(w, 201, app)
}
