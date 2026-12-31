//go:build linux

package files

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/sys/unix"
)

const copyBodyLimit = 16384

func jsonResponse(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func failure(w http.ResponseWriter, err error) {
	status, code, message := 500, "STORAGE_UNAVAILABLE", "Storage operation failed"
	switch {
	case errors.Is(err, unix.E2BIG):
		status, code, message = 422, "UNSUPPORTED_OPERATION", "This directory exceeds the 50,000-entry safety limit"
	case errors.Is(err, ErrPath):
		status, code, message = 400, "INVALID_PATH", "Use a valid relative storage path"
	case errors.Is(err, unix.EXDEV), errors.Is(err, unix.ELOOP):
		status, code, message = 403, "OUTSIDE_ROOT", "Links and filesystem boundaries cannot be followed"
	case errors.Is(err, os.ErrNotExist):
		status, code, message = 404, "NOT_FOUND", "Entry not found"
	case errors.Is(err, os.ErrExist):
		status, code, message = 409, "ALREADY_EXISTS", "An entry with this name already exists"
	case errors.Is(err, os.ErrPermission), errors.Is(err, unix.EROFS):
		status, code, message = 403, "PERMISSION_DENIED", "Storage is read-only or access is denied"
	case errors.Is(err, unix.ENOTEMPTY):
		status, code, message = 409, "NOT_EMPTY", "Directory is not empty; confirm recursive deletion"
	case errors.Is(err, unix.EFBIG):
		status, code, message = 413, "TOO_LARGE", "File exceeds the configured size limit"
	case errors.Is(err, unix.ENOSPC):
		status, code, message = 507, "STORAGE_FULL", "Storage has no free space"
	case errors.Is(err, unix.EBUSY):
		status, code, message = 429, "UPLOAD_BUSY", "Too many file transfers; try again later"
	case errors.Is(err, context.DeadlineExceeded):
		status, code, message = 504, "OPERATION_TIMEOUT", "File copy timed out"
	case errors.Is(err, context.Canceled):
		status, code, message = 408, "OPERATION_CANCELLED", "File operation was cancelled"
	case errors.Is(err, unix.EINVAL):
		status, code, message = 400, "UNSUPPORTED_OPERATION", "This operation is not supported for this entry"
	}
	if status >= 500 {
		slog.Error("storage operation failed", "code", code, "error", err)
	}
	jsonResponse(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}
func (s *Service) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /archive", s.archive)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) { jsonResponse(w, 200, map[string]string{"status": "ok"}) })
	mux.HandleFunc("GET /root", func(w http.ResponseWriter, r *http.Request) {
		var stat unix.Statfs_t
		if err := unix.Fstatfs(int(s.root.Fd()), &stat); err != nil {
			failure(w, err)
			return
		}
		jsonResponse(w, 200, map[string]any{"name": "Shared storage", "writable": s.Writable && stat.Flags&unix.ST_RDONLY == 0, "availableBytes": stat.Bavail * uint64(stat.Bsize), "totalBytes": stat.Blocks * uint64(stat.Bsize), "maxUploadBytes": s.MaxUpload})
	})
	mux.HandleFunc("GET /folder-usage", s.folderUsage)
	mux.HandleFunc("GET "+duplicateInternal, s.duplicateInsights)
	mux.HandleFunc("GET "+compareInternal, s.folderCompare)
	mux.HandleFunc("GET "+integrityInternal, s.integrity)
	mux.HandleFunc("GET "+treeInternal, s.treeSearch)
	mux.HandleFunc("GET /entries", func(w http.ResponseWriter, r *http.Request) {
		q, err := url.ParseQuery(r.URL.RawQuery)
		rawMatch := q.Get("q")
		if err != nil || len(q["q"]) > 1 || len(rawMatch) > 400 ||
			!utf8.ValidString(rawMatch) || strings.ContainsFunc(rawMatch, unicode.IsControl) {
			jsonResponse(w, http.StatusBadRequest, map[string]any{
				"error": map[string]string{"code": "INVALID_QUERY", "message": "Use a short, plain-text search term"},
			})
			return
		}
		var offset, limit int
		if raw := q.Get("offset"); raw != "" {
			v, err := strconv.Atoi(raw)
			if err != nil {
				failure(w, ErrPath)
				return
			}
			offset = v
		}
		if raw := q.Get("limit"); raw != "" {
			v, err := strconv.Atoi(raw)
			if err != nil {
				failure(w, ErrPath)
				return
			}
			limit = v
		}
		if offset < 0 || offset > 1000000 || limit < 0 {
			failure(w, ErrPath)
			return
		}
		if limit == 0 || limit > 500 {
			limit = 100
		}
		entries, total, err := s.list(r.Context(), q.Get("path"), q.Get("sort"), strings.TrimSpace(rawMatch), q.Get("hidden") == "1", offset, limit)
		if err != nil {
			failure(w, err)
			return
		}
		jsonResponse(w, 200, map[string]any{"entries": entries, "total": total, "offset": offset, "limit": limit})
	})
	mux.HandleFunc("POST /directories", func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Path string `json:"path"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 8192)
		if json.NewDecoder(r.Body).Decode(&input) != nil {
			failure(w, ErrPath)
			return
		}
		if err := s.Mkdir(input.Path); err != nil {
			failure(w, err)
			return
		}
		jsonResponse(w, 201, map[string]string{"path": input.Path})
	})
	mux.HandleFunc("POST /move", func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Source string `json:"source"`
			Target string `json:"target"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 16384)
		if json.NewDecoder(r.Body).Decode(&input) != nil {
			failure(w, ErrPath)
			return
		}
		if err := s.Move(input.Source, input.Target); err != nil {
			failure(w, err)
			return
		}
		w.WriteHeader(204)
	})
	mux.HandleFunc("POST /copy", func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Source string  `json:"source"`
			Name   *string `json:"name"`
			Folder *string `json:"folder"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, copyBodyLimit)
		decoder := json.NewDecoder(r.Body)
		decoder.DisallowUnknownFields()
		if decoder.Decode(&input) != nil || decoder.Decode(new(any)) != io.EOF {
			failure(w, ErrPath)
			return
		}
		// Leave room for the Core gateway's response-header timeout.
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		var err error
		switch {
		case input.Name != nil && input.Folder == nil:
			err = s.Copy(ctx, input.Source, *input.Name)
		case input.Folder != nil && input.Name == nil:
			err = s.CopyTo(ctx, input.Source, *input.Folder)
		default:
			err = ErrPath
		}
		if err != nil {
			failure(w, err)
			return
		}
		w.WriteHeader(204)
	})
	mux.HandleFunc("DELETE /entries", func(w http.ResponseWriter, r *http.Request) {
		if err := s.Delete(r.URL.Query().Get("path"), r.URL.Query().Get("recursive") == "1"); err != nil {
			failure(w, err)
			return
		}
		w.WriteHeader(204)
	})
	mux.HandleFunc("POST /restore-copy", s.restoreCopy)
	mux.HandleFunc("PUT /content", func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, s.MaxUpload+1)
		if err := s.upload(r.Context(), r.URL.Query().Get("path"), r.Body); err != nil {
			failure(w, err)
			return
		}
		w.WriteHeader(204)
	})
	mux.HandleFunc("GET /content", func(w http.ResponseWriter, r *http.Request) {
		f, err := s.Download(r.URL.Query().Get("path"))
		if err != nil {
			failure(w, err)
			return
		}
		defer f.Close()
		info, err := f.Stat()
		if err != nil {
			failure(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": info.Name()}))
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'")
		http.ServeContent(w, r, info.Name(), info.ModTime(), f)
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if r.URL.Path != "/health" {
			if r.Header.Get("X-Usecloud-User") == "" {
				jsonResponse(w, 401, map[string]any{"error": map[string]string{"code": "AUTH_REQUIRED", "message": "Core identity required"}})
				return
			}
			permission := "storage.shared.read"
			if r.Method != "GET" && !(r.Method == "POST" && r.URL.Path == "/archive") {
				permission = "storage.shared.write"
			}
			grants := strings.Split(r.Header.Get("X-Usecloud-Permissions"), ",")
			if !slices.Contains(grants, permission) ||
				(r.Method == "POST" && r.URL.Path == "/copy" && !slices.Contains(grants, "storage.shared.read")) {
				// The gateway sends headers before the body and closes each Unix
				// connection. Closing on unread bytes can turn this 403 into EPIPE
				// at the proxy. Discard only a bounded envelope, never parse it.
				limit := int64(0)
				switch r.URL.Path {
				case "/copy":
					limit = copyBodyLimit
				case "/archive":
					limit = archiveRequestLimit
				}
				if r.Method == http.MethodPost && r.ContentLength > 0 && r.ContentLength <= limit &&
					http.NewResponseController(w).SetReadDeadline(time.Now().Add(time.Second)) == nil {
					_, _ = io.CopyN(io.Discard, r.Body, r.ContentLength)
				}
				failure(w, os.ErrPermission)
				return
			}
		}
		mux.ServeHTTP(w, r)
	})
}
