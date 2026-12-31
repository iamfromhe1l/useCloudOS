package api

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"time"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/buildinfo"
	"usecloudos/backend/internal/system"
)

type SystemService interface {
	Info(context.Context) (system.Info, error)
	Resources(context.Context) (system.Resources, error)
	Filesystems(context.Context) ([]system.Filesystem, error)
}

type API struct {
	systemService SystemService
	healthAuth    *auth.Auth
	upsReader     *system.UPSReader
	logger        *slog.Logger
	version       buildinfo.Info
}

func New(systemService SystemService, logger *slog.Logger, version buildinfo.Info) *API {
	return &API{
		systemService: systemService,
		logger:        logger,
		version:       version,
	}
}

func (a *API) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/v1/health", a.getOnly(a.health))
	mux.HandleFunc("/api/v1/version", a.getOnly(a.getVersion))
	mux.HandleFunc("/api/v1/system/core-update-plan", a.getOnly(a.coreUpdatePlan))
	mux.HandleFunc("/api/v1/system/info", a.getOnly(a.systemInfo))
	mux.HandleFunc("/api/v1/system/ups", a.ups)
	mux.HandleFunc("/api/v1/system/resources", a.getOnly(a.systemResources))
	mux.HandleFunc("/api/v1/storage/filesystems", a.getOnly(a.filesystems))
	mux.HandleFunc("/api/v1/storage/devices", a.getOnly(a.devices))
	mux.HandleFunc("/api/v1/storage/devices/health", a.getOnly(a.deviceHealth))
	mux.HandleFunc("/api/v1/storage/activity", a.getOnly(a.activity))
	mux.HandleFunc("/api/v1/", func(writer http.ResponseWriter, _ *http.Request) {
		writeError(writer, http.StatusNotFound, "NOT_FOUND", "API endpoint not found")
	})
	return mux
}

func (a *API) health(writer http.ResponseWriter, _ *http.Request) {
	writeJSON(writer, http.StatusOK, map[string]string{"status": "ok"})
}

func (a *API) getVersion(writer http.ResponseWriter, _ *http.Request) {
	writeJSON(writer, http.StatusOK, a.version)
}

// The platform's Auth.Protect middleware resolves the authenticated principal.
// Diagnostics about an operator-only update plan retain the administrator boundary.
func (a *API) coreUpdatePlan(writer http.ResponseWriter, request *http.Request) {
	writer.Header().Set("Cache-Control", "no-store")
	if auth.User(request.Context()).Role != "admin" {
		writeError(writer, http.StatusForbidden, "PERMISSION_DENIED", "Administrator permission required")
		return
	}
	writeJSON(writer, http.StatusOK, system.PlanCoreUpdate(a.version))
}

func (a *API) systemInfo(writer http.ResponseWriter, request *http.Request) {
	info, err := a.systemService.Info(request.Context())
	if err != nil {
		a.logger.ErrorContext(request.Context(), "failed to read system information", "error", err)
		writeError(writer, http.StatusInternalServerError, "SYSTEM_INFO_UNAVAILABLE", "failed to read system information")
		return
	}
	writeJSON(writer, http.StatusOK, info)
}

func (a *API) systemResources(writer http.ResponseWriter, request *http.Request) {
	resources, err := a.systemService.Resources(request.Context())
	if err != nil {
		a.logger.ErrorContext(request.Context(), "failed to read system resources", "error", err)
		writeError(writer, http.StatusInternalServerError, "SYSTEM_RESOURCES_UNAVAILABLE", "failed to read system resources")
		return
	}
	writeJSON(writer, http.StatusOK, resources)
}

func (a *API) filesystems(writer http.ResponseWriter, request *http.Request) {
	filesystems, err := a.systemService.Filesystems(request.Context())
	if err != nil {
		a.logger.ErrorContext(request.Context(), "failed to read filesystems", "error", err)
		writeError(writer, http.StatusInternalServerError, "FILESYSTEMS_UNAVAILABLE", "failed to read filesystem information")
		return
	}
	writeJSON(writer, http.StatusOK, map[string][]system.Filesystem{"filesystems": filesystems})
}

func (a *API) getOnly(handler http.HandlerFunc) http.HandlerFunc {
	return func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodGet {
			writeMethodNotAllowed(writer, http.MethodGet)
			return
		}
		handler(writer, request)
	}
}

func writeMethodNotAllowed(writer http.ResponseWriter, allowed string) {
	writer.Header().Set("Allow", allowed)
	writeError(writer, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "method not allowed")
}

func writeJSON(writer http.ResponseWriter, status int, value any) {
	writer.Header().Set("Content-Type", "application/json")
	writer.WriteHeader(status)
	if err := json.NewEncoder(writer).Encode(value); err != nil {
		// The response is already committed. Request middleware will record the
		// status; the error cannot safely be exposed to the client here.
		return
	}
}

func writeError(writer http.ResponseWriter, status int, code, message string) {
	writeJSON(writer, status, struct {
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}{Error: struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	}{Code: code, Message: message}})
}

func (a *API) devices(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if auth.User(r.Context()).Role != "admin" {
		writeError(w, http.StatusForbidden, "PERMISSION_DENIED", "Administrator permission required")
		return
	}
	if reader, ok := a.systemService.(system.InventoryReader); ok {
		if result, err := reader.Inventory(r.Context()); err == nil && r.Context().Err() == nil {
			writeJSON(w, http.StatusOK, result)
			return
		}
	}
	writeError(w, http.StatusServiceUnavailable, "INVENTORY_UNAVAILABLE", "Device inventory unavailable")
}

func (a *API) activity(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if auth.User(r.Context()).Role != "admin" {
		writeError(w, http.StatusForbidden, "PERMISSION_DENIED", "Administrator permission required")
		return
	}
	if reader, ok := a.systemService.(system.ActivityReader); ok {
		if result, e := reader.Activity(r.Context()); e == nil && r.Context().Err() == nil {
			// Protect authenticated the original request. After the blocking sample,
			// confirm the same session generation, principal and role before release.
			// Preserve legacy counters without adding location data to development mode.
			if a.healthAuth == nil || a.healthAuth.Pool == nil {
				result.Inventory = nil
			} else {
				ctx, cancel := context.WithTimeout(r.Context(), time.Second)
				defer cancel()
				_, deadline, live := a.healthAuth.CurrentAdminSessionDeadline(ctx)
				if !live || !time.Now().Before(deadline) {
					writeError(w, http.StatusForbidden, "PERMISSION_DENIED", "Current administrator session required")
					return
				}
			}
			writeJSON(w, http.StatusOK, result)
			return
		}
	}
	writeError(w, http.StatusServiceUnavailable, "ACTIVITY_UNAVAILABLE", "Activity unavailable")
}
