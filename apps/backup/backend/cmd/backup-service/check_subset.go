//go:build linux

package main

import (
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
)

const subsetKind = "check-subset"

// The gateway authorizes background.run, strips caller identity headers and
// forwards the installed app's grants. Never accept caller-supplied Restic flags.
func (s *service) checkSubset(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	users, grants := r.Header.Values("X-Usecloud-User"), r.Header.Values("X-Usecloud-Permissions")
	if len(users) != 1 || users[0] == "" || len(grants) != 1 || !slices.Contains(strings.Split(grants[0], ","), "background.run") {
		http.Error(w, "Check not authorized.", 403)
		return
	}
	id := s.id
	if id == "" {
		id = legacyPlanID
	}
	raw := r.URL.RawQuery
	if len(raw) > 64 || strings.Count(raw, "&") != 1 || strings.Contains(raw, "%") || r.URL.EscapedPath() != "/check-subset" || r.ContentLength != 0 || len(r.TransferEncoding) != 0 {
		http.Error(w, "Invalid partial check.", 400)
		return
	}
	q, err := url.ParseQuery(raw)
	part := q.Get("part")
	if err != nil || q.Get("plan") != id || len(part) != 1 || part[0] < '1' || part[0] > '8' {
		http.Error(w, "Invalid check group or plan.", 400)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if r.Context().Err() != nil || s.lifetime.Err() != nil {
		http.Error(w, "Check unavailable.", 503)
		return
	}
	if err := s.startOperation(subsetKind, time.Now().UTC(), nil, int(part[0]-'0'), 30*time.Minute); err != nil {
		if isCapacityError(err) {
			http.Error(w, "Could not save operation.", 507)
			return
		}
		http.Error(w, "Check unavailable. Verify the plan and repository activity.", 409)
		return
	}
	w.WriteHeader(204)
}
