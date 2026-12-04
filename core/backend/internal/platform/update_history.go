package platform

import (
	"net/http"
	"regexp"
	"usecloudos/backend/internal/auth"

	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/gateway"
	"usecloudos/backend/internal/manifest"
)

func (h HTTP) updateHistory(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !admin(w, r) {
		return
	}
	id := r.PathValue("id")
	if !manifest.ValidID(id) {
		gateway.Error(w, 400, "INVALID_APP_ID", "Invalid application ID")
		return
	}
	entries, err := h.Database.UpdateHistory(r.Context(), id)
	if err != nil {
		gateway.Error(w, 503, "UPDATE_HISTORY_UNAVAILABLE", "Update history unavailable")
		return
	}
	JSON(w, 200, struct {
		Entries []database.UpdateHistoryEntry `json:"entries"`
	}{Entries: entries})
}

var updateAttemptID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

func (h HTTP) updateAttempt(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !admin(w, r) {
		return
	}
	id, attempt := r.PathValue("id"), r.PathValue("attempt")
	if !manifest.ValidID(id) || !updateAttemptID.MatchString(attempt) {
		gateway.Error(w, 400, "INVALID_UPDATE_ATTEMPT", "Invalid application or attempt identifier")
		return
	}
	result, err := h.Database.UpdateAttempt(r.Context(), id, auth.User(r.Context()).ID, attempt)
	if err != nil {
		gateway.Error(w, 503, "UPDATE_HISTORY_UNAVAILABLE", "Update result unavailable")
		return
	}
	JSON(w, 200, map[string]string{"result": result})
}
