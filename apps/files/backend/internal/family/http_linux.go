//go:build linux

package family

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// IdentityResolver is supplied by a trusted integration; no default reads
// browser headers, fields or local roles. This handler is intentionally not
// registered in the running Files service until the Core contract is wired.
type IdentityResolver func(context.Context) (string, error)

type MemberView struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type MemberPicker func(context.Context) ([]MemberView, error)

func respond(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func fail(w http.ResponseWriter, err error) {
	status, code := http.StatusServiceUnavailable, "FAMILY_UNAVAILABLE"
	switch {
	case errors.Is(err, ErrDenied), errors.Is(err, os.ErrPermission):
		status, code = http.StatusForbidden, "ACCESS_DENIED"
	case errors.Is(err, ErrInvalid):
		status, code = http.StatusBadRequest, "INVALID_INPUT"
	case errors.Is(err, os.ErrExist):
		status, code = http.StatusConflict, "ALREADY_EXISTS"
	case errors.Is(err, os.ErrNotExist):
		status, code = http.StatusNotFound, "NOT_FOUND"
	}
	respond(w, status, map[string]any{"error": map[string]string{"code": code, "message": "Family operation could not be completed"}})
}

func decode(w http.ResponseWriter, r *http.Request, value any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 8192)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if decoder.Decode(value) != nil || decoder.Decode(new(any)) != io.EOF {
		return ErrInvalid
	}
	return nil
}

func (d *Documents) Handler(identity IdentityResolver, picker MemberPicker) http.Handler {
	mux := http.NewServeMux()
	handle := func(pattern string, operation func(http.ResponseWriter, *http.Request, string) error) {
		mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			if identity == nil {
				fail(w, ErrUnavailable)
				return
			}
			actor, err := identity(r.Context())
			if err != nil || actor == "" {
				fail(w, ErrUnavailable)
				return
			}
			if err := operation(w, r, actor); err != nil {
				fail(w, err)
			}
		})
	}
	handle("GET /family/folders", func(w http.ResponseWriter, r *http.Request, actor string) error {
		value, err := d.catalog.List(actor)
		if err != nil {
			return err
		}
		respond(w, 200, value)
		return nil
	})
	handle("POST /family/folders", func(w http.ResponseWriter, r *http.Request, actor string) error {
		var body struct {
			Name string `json:"name"`
		}
		if err := decode(w, r, &body); err != nil {
			return err
		}
		value, err := d.Create(actor, body.Name)
		if err != nil {
			return err
		}
		respond(w, 201, value)
		return nil
	})
	handle("GET /family/members", func(w http.ResponseWriter, r *http.Request, actor string) error {
		if _, err := d.catalog.List(actor); err != nil {
			return err
		}
		if picker == nil {
			return ErrUnavailable
		}
		members, err := picker(r.Context())
		if err != nil || len(members) > 256 {
			return ErrUnavailable
		}
		result := []MemberView{}
		seen := map[string]bool{}
		d.catalog.mu.RLock()
		defer d.catalog.mu.RUnlock()
		for _, member := range members {
			if member.ID == "" || member.Name == "" || seen[member.ID] {
				return ErrUnavailable
			}
			seen[member.ID] = true
			if err := d.catalog.eligible(member.ID); err != nil {
				return ErrUnavailable
			}
			if member.ID != actor {
				result = append(result, member)
			}
		}
		respond(w, 200, map[string]any{"members": result})
		return nil
	})
	handle("GET /family/grants", func(w http.ResponseWriter, r *http.Request, actor string) error {
		value, err := d.catalog.GrantStatus(actor, r.URL.Query().Get("folder"))
		if err != nil {
			return err
		}
		respond(w, 200, map[string]any{"grants": value})
		return nil
	})
	handle("PUT /family/grants", func(w http.ResponseWriter, r *http.Request, actor string) error {
		var body struct {
			Member string `json:"member"`
			Access Access `json:"access"`
		}
		if err := decode(w, r, &body); err != nil {
			return err
		}
		if err := d.catalog.SetGrant(actor, r.URL.Query().Get("folder"), body.Member, body.Access); err != nil {
			return err
		}
		w.WriteHeader(204)
		return nil
	})
	handle("DELETE /family/grants", func(w http.ResponseWriter, r *http.Request, actor string) error {
		if err := d.catalog.Revoke(actor, r.URL.Query().Get("folder"), r.URL.Query().Get("member")); err != nil {
			return err
		}
		w.WriteHeader(204)
		return nil
	})
	handle("GET /family/entries", func(w http.ResponseWriter, r *http.Request, actor string) error {
		// Room for a fully escaped 4096-byte path and 400-byte query.
		if len(r.URL.RawQuery) > 14*1024 {
			return ErrInvalid
		}
		q, err := url.ParseQuery(r.URL.RawQuery)
		if err != nil {
			return ErrInvalid
		}
		for key, values := range q {
			if len(values) != 1 {
				return ErrInvalid
			}
			switch key {
			case "folder", "path", "offset", "limit", "sort", "q":
			default:
				return ErrInvalid
			}
		}
		match := q.Get("q")
		if len(match) > 400 || !utf8.ValidString(match) || strings.ContainsFunc(match, unicode.IsControl) || strings.ContainsAny(match, "/\\") {
			return ErrInvalid
		}
		match = strings.TrimSpace(match)
		if q.Has("q") && match == "" {
			return ErrInvalid
		}
		order := "name"
		if q.Has("sort") {
			order = q.Get("sort")
		}
		switch order {
		case "name", "size", "type", "modified":
		default:
			return ErrInvalid
		}
		offset, limit := 0, 100
		if q.Has("offset") {
			offset, err = strconv.Atoi(q.Get("offset"))
			if err != nil {
				return ErrInvalid
			}
		}
		if q.Has("limit") {
			limit, err = strconv.Atoi(q.Get("limit"))
			if err != nil {
				return ErrInvalid
			}
		}
		entries, total, err := d.list(r.Context(), actor, q.Get("folder"), q.Get("path"), order, match, offset, limit)
		if err != nil {
			return err
		}
		result := map[string]any{"entries": entries, "total": total, "offset": offset, "limit": limit}
		if q.Has("q") || q.Has("sort") {
			// Older services silently ignored these options. Confirm both for new clients.
			result["q"], result["sort"] = match, order
		}
		respond(w, 200, result)
		return nil
	})
	handle("POST /family/directories", func(w http.ResponseWriter, r *http.Request, actor string) error {
		var body struct {
			Path string `json:"path"`
		}
		if err := decode(w, r, &body); err != nil {
			return err
		}
		if err := d.Mkdir(actor, r.URL.Query().Get("folder"), body.Path); err != nil {
			return err
		}
		w.WriteHeader(204)
		return nil
	})
	handle("PUT /family/content", func(w http.ResponseWriter, r *http.Request, actor string) error {
		r.Body = http.MaxBytesReader(w, r.Body, d.storage.MaxUpload+1)
		q := r.URL.Query()
		if err := d.Upload(r.Context(), actor, q.Get("folder"), q.Get("path"), r.Body); err != nil {
			if errors.Is(err, ErrDenied) {
				discardDeniedUpload(w, r)
			}
			return err
		}
		w.WriteHeader(204)
		return nil
	})
	handle("GET /family/content", func(w http.ResponseWriter, r *http.Request, actor string) error {
		q := r.URL.Query()
		return d.Read(actor, q.Get("folder"), q.Get("path"), func(file *os.File) error {
			info, err := file.Stat()
			if err != nil {
				return err
			}
			w.Header().Set("Content-Type", "application/octet-stream")
			w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": info.Name()}))
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'")
			http.ServeContent(w, r, info.Name(), info.ModTime(), file)
			return nil
		})
	})
	return mux
}

// With Connection: close the Unix server can return before the gateway
// finishes writing, turning an access denial into a proxy transport error.
// Only discard small, already expected bodies after the access decision.
func discardDeniedUpload(w http.ResponseWriter, r *http.Request) {
	if !r.Close || r.ContentLength <= 0 || r.ContentLength > 4096 || len(r.Header.Values("Expect")) != 0 || r.Context().Err() != nil {
		return
	}
	deadline := time.Now().Add(250 * time.Millisecond)
	if limit, ok := r.Context().Deadline(); ok && limit.Before(deadline) {
		deadline = limit
	}
	controller := http.NewResponseController(w)
	if controller.SetReadDeadline(deadline) != nil {
		return
	}
	defer controller.SetReadDeadline(time.Time{})
	remaining := make([]byte, r.ContentLength)
	for len(remaining) > 0 && r.Context().Err() == nil {
		n, err := r.Body.Read(remaining)
		if err != nil || n == 0 {
			return
		}
		remaining = remaining[n:]
	}
}
