package api

import (
	"context"
	"net/http"
	"time"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/system"
)

// WithUPS injects a shared synthetic reader. Production leaves it unset.
func (a *API) WithUPS(reader *system.UPSReader) *API { a.upsReader = reader; return a }

func (a *API) ups(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	deny := func() { writeError(w, 403, "PERMISSION_DENIED", "Current administrator session required") }
	if auth.User(r.Context()).Role != "admin" || a.healthAuth == nil {
		deny()
		return
	}
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		writeError(w, 405, "METHOD_NOT_ALLOWED", "GET required")
		return
	}
	if r.URL.EscapedPath() != "/api/v1/system/ups" || r.URL.RawQuery != "" || r.URL.ForceQuery || r.ContentLength != 0 || len(r.TransferEncoding) != 0 {
		writeError(w, 400, "INVALID_REQUEST", "UPS check accepts no parameters")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	first, deadline, ok := a.healthAuth.CurrentAdminSessionDeadline(ctx)
	if !ok || !time.Now().Before(deadline) {
		deny()
		return
	}
	observation := a.upsReader.Observe(ctx)
	last, end, ok := a.healthAuth.CurrentAdminSessionDeadline(ctx)
	now := time.Now()
	if !ok || ctx.Err() != nil || last != first || !now.Before(deadline) || !now.Before(end) {
		deny()
		return
	}
	writeJSON(w, 200, observation.ForResponse(now))
}
