package platform

import (
	"context"
	"net/http"
	"time"
	"usecloudos/backend/internal/apppackage/upstreamlock"
)

const jellyfinBuildProfile = `application/json; profile="jellyfin-build-v1"`

const jellyfinPath = "/api/v1/store/candidates/jellyfin"

// This renderer has no access to catalog installation or service placement.
func (h HTTP) jellyfinEvidence(read func() (upstreamlock.JellyfinMetadata, bool)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		fail := func(code int) { JSON(w, code, map[string]string{"status": "unconfirmed"}) }
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", "GET")
			fail(405)
			return
		}
		if r.URL.EscapedPath() != jellyfinPath || r.URL.RawQuery != "" || r.URL.ForceQuery || r.ContentLength != 0 || len(r.TransferEncoding) != 0 {
			fail(400)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		first, deadline, ok := h.Auth.CurrentAdminSessionDeadline(ctx)
		if !ok || !time.Now().Before(deadline) || h.Database == nil || h.Database.Pool != h.Auth.Pool {
			fail(403)
			return
		}
		metadata, valid := read()
		// Existing Store versions require exactly the original response keys.
		accept := r.Header.Values("Accept")
		extended := len(accept) == 1 && accept[0] == jellyfinBuildProfile
		var project upstreamlock.JellyfinProjectDisplay
		if valid && extended {
			project, valid = upstreamlock.JellyfinProjectSnapshot()
			valid = valid && project.Server == metadata.Revision && project.Platform == metadata.Platform
		}
		last, end, ok := h.Auth.CurrentAdminSessionDeadline(ctx)
		if !ok || first != last || ctx.Err() != nil || !time.Now().Before(deadline) || !time.Now().Before(end) {
			fail(403)
			return
		}
		if !valid {
			fail(503)
			return
		}
		reply := map[string]any{
			"metadata": metadata, "digest": "metadata-match-only", "provenance": "unproven",
			"snapshotRevision": "6ec0152edcc4abab40d8bd8997f9e7797fe01d29", "committedAt": "2026-12-28T13:32:57Z",
			"package": nil, "approval": "none", "installation": "blocked",
			"placement": "unknown", "runtime": "unknown", "backup": "unknown", "network": "unknown",
			"proposed": map[string]string{"/config": "retained", "/cache": "separate", "/media": "read-only", "lan": "default-off"},
		}
		if extended {
			reply["projectBuild"] = project
		}
		w.Header().Add("Vary", "Accept")
		JSON(w, 200, reply)
	}
}
