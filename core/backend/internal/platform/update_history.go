package platform

import (
	"net/http"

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
