package api

import (
	"context"
	"net/http"
	"net/url"
	"time"
	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/system"
)

// WithHealthAuth must use the same pool as Protect. Missing wiring disables
// only explicit health reads, never the ordinary device inventory.
func (a *API) WithHealthAuth(authority auth.Auth) *API {
	a.healthAuth = &authority
	return a
}

func (a *API) deviceHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	deny := func() { writeError(w, 403, "PERMISSION_DENIED", "Current administrator session required") }
	unavailable := func() { writeError(w, 503, "HEALTH_UNAVAILABLE", "Health observation unavailable") }
	if auth.User(r.Context()).Role != "admin" {
		deny()
		return
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	name := q.Get("device")
	if err != nil || len(q) != 1 || len(q["device"]) != 1 || !system.ValidDeviceName(name) {
		writeError(w, 400, "INVALID_DEVICE", "Select one inventory device")
		return
	}
	reader, ok := a.systemService.(system.HealthInventoryReader)
	if !ok || a.healthAuth == nil {
		unavailable()
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()
	first, deadline, ok := a.healthAuth.CurrentAdminSessionDeadline(ctx)
	if !ok || !time.Now().Before(deadline) {
		deny()
		return
	}
	start := time.Now()
	inv, err := reader.HealthInventory(ctx, name)
	last, end, ok := a.healthAuth.CurrentAdminSessionDeadline(ctx)
	now := time.Now()
	if !ok || last != first || !now.Before(deadline) || !now.Before(end) {
		deny()
		return
	}
	if err != nil || ctx.Err() != nil {
		unavailable()
		return
	}
	var selected *system.DeviceHealth
	for _, d := range inv.Devices {
		if d.Health == nil {
			continue
		}
		if selected != nil || d.Name != name || d.Kind != "disk" {
			unavailable()
			return
		}
		selected = d.Health
	}
	if selected == nil {
		writeError(w, 404, "DISK_NOT_FOUND", "Disk not observed")
		return
	}
	if inv.Partial || inv.Truncated {
		if selected.Status != "unknown" {
			*selected = system.DeviceHealth{Status: "partial"}
		}
	} else {
		switch selected.Status {
		case "passed", "failed":
			at := selected.ObservedAt
			if at == nil || at.After(now) || at.IsZero() {
				*selected = system.DeviceHealth{Status: "unknown"}
			} else if at.Before(start) || now.Sub(*at) > 3*time.Second {
				*selected = system.DeviceHealth{Status: "stale"}
			}
		case "denied", "unsupported", "timeout", "unavailable", "partial", "stale", "unknown":
			selected.ObservedAt = nil
		default:
			*selected = system.DeviceHealth{Status: "unknown"}
		}
	}
	writeJSON(w, 200, inv)
}
