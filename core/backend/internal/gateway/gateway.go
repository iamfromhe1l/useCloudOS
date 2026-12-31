package gateway

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"usecloudos/backend/internal/auth"
	"usecloudos/backend/internal/database"
	"usecloudos/backend/internal/manifest"
	"usecloudos/backend/internal/registry"
)

type Gateway struct {
	FilesDB         *database.Database
	SearchDB        *database.Database
	Repository      registry.Repository
	SocketRoot      string
	KeyAllowed      func(context.Context, string) bool
	Audit           func(*http.Request, string, string, string)
	AllowUntrusted  bool
	FamilyDirectory auth.FamilyDirectory
	FamilyEnabled   bool
	CompareSnapshot func(context.Context, string, string, [16]byte) (registry.Application, time.Time, error)
	CompareSession  func(context.Context) (auth.SessionGeneration, time.Time, bool)
}

func Error(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]string{"code": code, "message": message}})
}

type routeDenial struct {
	status        int
	code, message string
}

// FamilyVisible projects only the Files landing request. It never forwards a
// request or returns the directory. Every actual operation is checked anew.
func (g Gateway) FamilyVisible(ctx context.Context, app registry.Application) bool {
	if app.Manifest.Metadata.ID != "files" || !g.FamilyEnabled || g.Repository == nil || g.KeyAllowed == nil {
		return false
	}
	// Runtime probes may have taken time since List. Do not project a
	// stale grant or use the observed runtime status as the registry state.
	current, err := g.Repository.Get(ctx, "files")
	if err != nil || current.Manifest.Metadata.ID != "files" || current.Snapshot() != app.Snapshot() {
		return false
	}
	_, identity, denied := g.resolveRoute(ctx, current, "files", http.MethodGet, "/family/folders")
	return denied == nil && identity != ""
}

func (g Gateway) resolveRoute(ctx context.Context, app registry.Application, id, method, requestPath string) (string, string, *routeDenial) {
	permission, ok := app.Manifest.RequiredPermission(method, requestPath)
	familyRoute := id == "files" && strings.HasPrefix(requestPath, "/family/")
	allowed := ok && app.Has(permission) && auth.Allowed(auth.User(ctx), permission)
	var familyContext string
	if familyRoute || permission == manifest.FamilyPermission {
		allowed = false
		if familyRoute && ok && permission == manifest.FamilyPermission && app.Has(permission) && manifest.FamilyRoute(method, requestPath) && app.Manifest.Runtime.Type == "native" && g.FamilyEnabled {
			identity, err := auth.ResolveFamilyIdentity(ctx, g.FamilyDirectory)
			if err == nil {
				encoded, err := json.Marshal(identity)
				if err == nil && len(encoded) <= 32<<10 {
					familyContext = base64.RawURLEncoding.EncodeToString(encoded)
					allowed = true
				}
			}
		}
	}
	if !allowed {
		return "", "", &routeDenial{403, "PERMISSION_DENIED", "Application permission denied"}
	}
	if g.KeyAllowed != nil && !g.KeyAllowed(ctx, app.PublisherKey) {
		return "", "", &routeDenial{403, "PUBLISHER_REVOKED", "Application publisher key revoked"}
	}
	if !g.AllowUntrusted && (app.Trust != "verified" || app.PublisherKey == "") {
		return "", "", &routeDenial{403, "UNTRUSTED_APPLICATION", "Application is not trusted under current platform policy"}
	}
	if app.Manifest.Backend == nil || app.Status == "failed" || app.Status == "stopped" {
		return "", "", &routeDenial{503, "APP_UNAVAILABLE", "Application service unavailable"}
	}
	socket := filepath.Join(g.SocketRoot, app.Manifest.Metadata.ID, app.Manifest.Backend.Socket)
	if app.Manifest.Runtime.Type != "native" || app.Manifest.Backend.Type != "native" || app.Manifest.Backend.Socket != app.Manifest.Metadata.ID+".sock" {
		return "", "", &routeDenial{503, "APP_UNAVAILABLE", "Invalid service metadata"}
	}
	info, err := os.Lstat(socket)
	if err != nil || info.Mode()&os.ModeSocket == 0 || info.Mode().Perm()&0002 != 0 {
		return "", "", &routeDenial{503, "APP_UNAVAILABLE", "Application socket unavailable"}
	}
	parent, err := os.Lstat(filepath.Dir(socket))
	if err != nil || !parent.IsDir() || parent.Mode().Perm()&0007 != 0 {
		return "", "", &routeDenial{503, "APP_UNAVAILABLE", "Unsafe service directory"}
	}
	owner, okOwner := info.Sys().(*syscall.Stat_t)
	directoryOwner, okDirectory := parent.Sys().(*syscall.Stat_t)
	if !okOwner || !okDirectory || owner.Uid != directoryOwner.Uid {
		return "", "", &routeDenial{503, "APP_UNAVAILABLE", "Invalid socket owner"}
	}
	return socket, familyContext, nil
}

func (g Gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	suffix := strings.TrimPrefix(r.URL.Path, "/api/apps/")
	parts := strings.SplitN(suffix, "/", 2)
	if len(parts) != 2 || !manifest.ValidID(parts[0]) {
		Error(w, 404, "APP_NOT_FOUND", "Application not found")
		return
	}
	requestPath := "/" + parts[1]
	if SensitiveRestoreRequest(r) {
		w.Header().Set("Cache-Control", "no-store")
	}
	var check filesCheck
	if parts[0] == "files" {
		switch requestPath {
		case duplicatePrivate, folderComparePrivate, integrityPrivate, treePrivate:
			w.Header().Set("Cache-Control", "no-store")
			Error(w, 403, "PERMISSION_DENIED", "Private route")
			return
		case duplicatePublic:
			check = filesCheck{duplicatePublic, duplicatePrivate, 10 * time.Second, validDuplicateRequest, duplicateBody}
		case treePublic:
			check = filesCheck{treePublic, treePrivate, 8 * time.Second, validTreeRequest, treeBody}
		case integrityPublic:
			check = filesCheck{integrityPublic, integrityPrivate, 14 * time.Second, validIntegrityRequest, integrityBody}
		case folderComparePublic:
			check = filesCheck{folderComparePublic, folderComparePrivate, 14 * time.Second, validFolderCompareRequest, folderCompareBody}
		}
	}
	if check.public != "" {
		w.Header().Set("Cache-Control", "no-store")
		if !check.valid(r) {
			Error(w, 400, "INVALID_QUERY", "Invalid folder check request")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), check.timeout)
		defer cancel()
		r = r.WithContext(ctx)
	}
	if parts[0] == "backup" && (requestPath == compareInternal || requestPath == subtreeInternal || requestPath == diffInternal || requestPath == searchInternal || requestPath == folderPlanInternal) {
		Error(w, 403, "PERMISSION_DENIED", "Private route")
		return
	}
	if path.Clean(requestPath) != requestPath || strings.Contains(requestPath, "\\") {
		Error(w, 400, "INVALID_PATH", "Invalid application path")
		return
	}
	app, err := g.Repository.Get(r.Context(), parts[0])
	if err != nil {
		if errors.Is(err, registry.ErrNotFound) {
			Error(w, 404, "APP_NOT_FOUND", "Application not installed")
		} else {
			Error(w, 503, "REGISTRY_UNAVAILABLE", "Application registry unavailable")
		}
		return
	}
	socket, familyContext, denied := g.resolveRoute(r.Context(), app, parts[0], r.Method, requestPath)
	if denied != nil {
		if denied.code == "PERMISSION_DENIED" && g.Audit != nil {
			g.Audit(r, "app.request.denied", parts[0], "denied")
		}
		Error(w, denied.status, denied.code, denied.message)
		return
	}
	transport := &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{Timeout: 3 * time.Second}).DialContext(ctx, "unix", socket)
	}, ResponseHeaderTimeout: 40 * time.Second, DisableKeepAlives: true}
	defer transport.CloseIdleConnections()
	if check.public != "" {
		g.filesCheck(w, r, app, transport, check)
		return
	}
	if parts[0] == "backup" && requestPath == "/restore" {
		// Reject malformed fields before proxy rewriting can discard them.
		q, err := url.ParseQuery(r.URL.RawQuery)
		if err != nil {
			Error(w, 400, "INVALID_QUERY", "Invalid restore request")
			return
		}
		if folderPlanRequested(q) {
			g.backupFolderPlan(w, r, q, app, transport)
			return
		}
		if searchRequested(q) {
			g.backupSearch(w, r, q, app, transport)
			return
		}
		if entryRequested(q) {
			g.backupEntry(w, r, q, app, transport)
			return
		}
		if q.Has("diff") {
			g.backupDiff(w, r, q, app, transport)
			return
		}
		if q.Has("subtree") {
			g.backupSubtree(w, r, q, app, transport)
			return
		}
		if q.Has("compare") || q.Has("verify") {
			g.backupCompare(w, r, app, transport)
			return
		}
	}
	proxy := &httputil.ReverseProxy{Transport: transport, ModifyResponse: func(response *http.Response) error {
		if r.Method != "GET" && response.StatusCode >= 400 && g.Audit != nil {
			g.Audit(r, "app.operation.failed", parts[0], "failed")
		}
		return nil
	}, Rewrite: func(pr *httputil.ProxyRequest) {
		pr.Out.URL.Scheme = "http"
		pr.Out.URL.Host = "application"
		pr.Out.URL.Path = requestPath
		pr.Out.URL.RawPath = ""
		pr.Out.Host = "application"
		pr.Out.Header.Del("Cookie")
		pr.Out.Header.Del("Authorization")
		pr.Out.Header.Del("X-Usecloud-User")
		pr.Out.Header.Del("X-Usecloud-Role")
		pr.Out.Header.Del("X-Usecloud-Permissions")
		pr.Out.Header.Del("X-Usecloud-Family-Identity")
		if familyContext != "" {
			pr.Out.Header.Set("X-Usecloud-Family-Identity", familyContext)
		}
		pr.Out.Header.Set("X-Usecloud-User", auth.User(pr.In.Context()).ID)
		pr.Out.Header.Set("X-Usecloud-Permissions", strings.Join(app.Grants, ","))
	}, ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
		Error(w, 503, "APP_UNAVAILABLE", "Application service unavailable")
	}}
	// Stream directly. The app enforces domain size/concurrency limits. Core
	// retains a global 10 GiB ceiling and permits long, bounded file transfers.
	r.Body = http.MaxBytesReader(w, r.Body, (10<<30)+1)
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(30 * time.Minute))
	_ = http.NewResponseController(w).SetReadDeadline(time.Now().Add(30 * time.Minute))
	proxy.ServeHTTP(w, r)
}
