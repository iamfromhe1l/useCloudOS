package gateway

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgtype"
	"usecloudos/backend/internal/registry"
)

const searchInternal = "/internal/restore-search-v1"
const maxSearchBody = 256 << 10

func searchRequested(q url.Values) bool {
	for key := range q {
		k := strings.TrimSpace(key)
		if strings.EqualFold(k, "search") || strings.EqualFold(k, "q") {
			return true
		}
	}
	return false
}

func validSearchRequest(r *http.Request, q url.Values) bool {
	if !restoreFields(r, q, 8) || q.Get("file") != "." || q.Get("pick") != "." || q.Get("search") != "1" ||
		!subtreePlan.MatchString(q.Get("plan")) || !validArchivePath(q.Get("source")) ||
		!subtreeSnapshot.MatchString(q.Get("snapshot")) || !subtreeRevision.MatchString(q.Get("revision")) {
		return false
	}
	for field := range strings.SplitSeq(r.URL.RawQuery, "&") {
		key, _, _ := strings.Cut(field, "=")
		if !q.Has(key) {
			return false
		}
	}
	term := q.Get("q")
	return len(term) <= 256 && utf8.ValidString(term) && strings.TrimSpace(term) != "" && strings.IndexFunc(term, unicode.IsControl) < 0
}

func (g Gateway) backupSearch(w http.ResponseWriter, r *http.Request, q url.Values, pin registry.Application, tr *http.Transport) {
	w.Header().Set("Cache-Control", "no-store")
	if !validSearchRequest(r, q) {
		Error(w, 400, "INVALID_QUERY", "Invalid snapshot search")
		return
	}
	g.servePinnedRestore(w, r, q, pin, tr, stagedRestore{
		route: searchInternal, media: "application/json", limit: maxSearchBody,
		code: "SEARCH_UNAVAILABLE", message: "Snapshot search unavailable",
		validate: func(ctx context.Context, b []byte) bool { return ctx.Err() == nil && validSearchResponse(b, q) },
	})
}

func (g Gateway) servePinnedRestore(w http.ResponseWriter, r *http.Request, q url.Values, pin registry.Application, tr *http.Transport, mode stagedRestore) {
	_, exposed := pin.Manifest.RequiredPermission("GET", mode.route)
	if exposed || g.SearchDB == nil || g.SearchDB.Pool == nil || g.CompareSnapshot == nil {
		msg := mode.message
		if mode.route == searchInternal {
			msg = "Search unavailable"
		}
		Error(w, 403, "PERMISSION_DENIED", msg)
		return
	}
	// This Gateway is a request-local copy. Pin registry, publisher and both
	// permission rows across the two compareAuthority decisions. A concurrent
	// idle refresh must not invalidate the protected session generation.
	var first [4]string
	snapshot := g.CompareSnapshot
	g.CompareSnapshot = func(ctx context.Context, actor, subject string, gen [16]byte) (registry.Application, time.Time, error) {
		app, until, err := snapshot(ctx, actor, subject, gen)
		if err != nil {
			return registry.Application{}, time.Time{}, err
		}
		var rev [4]string
		var deadline time.Time
		var current registry.Application
		err = g.SearchDB.Pool.QueryRow(ctx, `SELECT a.record,a.xmin::text,k.xmin::text,r.xmin::text,b.xmin::text,
 LEAST(s.expires_at,s.last_seen_at+interval '12 hours')
 FROM installed_apps a
 JOIN publisher_keys k ON k.key_id=a.record->>'publisherKey' AND k.trusted AND k.revoked_at IS NULL
 JOIN app_permissions r ON r.app_id=a.id AND r.permission='storage.shared.read' AND r.granted
 JOIN app_permissions b ON b.app_id=a.id AND b.permission='background.run' AND b.granted
 JOIN sessions s ON s.generation=$1
 JOIN users u ON u.id=s.user_id
 WHERE a.id='backup' AND u.id=$2 AND u.family_subject::text=$3 AND u.role='admin'
 AND u.disabled_at IS NULL AND s.revoked_at IS NULL AND s.expires_at>now()
 AND s.last_seen_at>now()-interval '12 hours'`, pgtype.UUID{Bytes: gen, Valid: true}, actor, subject).Scan(&current, &rev[0], &rev[1], &rev[2], &rev[3], &deadline)
		if err != nil {
			return registry.Application{}, time.Time{}, err
		}
		if (first != ([4]string{}) && first != rev) || app.Snapshot() != current.Snapshot() {
			return registry.Application{}, time.Time{}, errors.New("search authority changed")
		}
		first = rev
		if until.Before(deadline) {
			deadline = until
		}
		return current, deadline, nil
	}
	g.serveStagedRestore(w, r, q, pin, tr, mode)
}

type searchMatch struct {
	Path string `json:"path"`
	Kind string `json:"kind"`
	Size int64  `json:"size"`
}
type searchReport struct {
	Plan     string        `json:"plan"`
	Source   string        `json:"source"`
	Snapshot string        `json:"snapshot"`
	Revision string        `json:"revision"`
	Query    string        `json:"query"`
	Complete bool          `json:"complete"`
	Matches  []searchMatch `json:"matches"`
}

func validSearchResponse(body []byte, q url.Values) bool {
	var v searchReport
	if len(body) > maxSearchBody || json.Unmarshal(body, &v) != nil || !v.Complete || v.Matches == nil || len(v.Matches) > 100 ||
		v.Plan != q.Get("plan") || v.Source != q.Get("source") || v.Snapshot != q.Get("snapshot") || v.Revision != q.Get("revision") || v.Query != q.Get("q") {
		return false
	}
	canonical, err := json.Marshal(v)
	if err != nil || !bytes.Equal(canonical, body) {
		return false
	}
	term := strings.Map(simpleSearchFold, v.Query)
	// Lower bound on the verified TAR: one header per explicit/implied
	// entry, padded file bodies and two terminating blocks. Only Backup can
	// account for unreported entries and extended headers.
	const block = 512
	names, index, remaining := 64<<10, 4<<20, maxDiffBytes-2*block
	last := ""
	type node struct{ name, kind string }
	seen := map[string]node{}
	for _, m := range v.Matches {
		names -= len(m.Path)
		if names < 0 || m.Path <= last || !validArchivePath(m.Path) || m.Kind == "directory" && strings.Count(m.Path, "/") >= 63 ||
			!strings.Contains(strings.Map(simpleSearchFold, m.Path), term) || !validDiffEntry(m.Kind, &m.Size) || m.Size > remaining {
			return false
		}
		remaining -= (m.Size + block - 1) / block * block
		last = m.Path
		// An omitted ancestor must be a nonmatching directory. Check aliases
		// even when the other spelling sorts after the child.
		for name, kind := m.Path, m.Kind; name != "."; name, kind = path.Dir(name), "directory" {
			key := strings.Map(simpleSearchFold, name)
			item := node{name, kind}
			if prior, ok := seen[key]; ok {
				if prior != item {
					return false
				}
				break
			}
			if name != m.Path && strings.Contains(key, term) {
				return false
			}
			remaining -= block
			index -= len(name)
			if remaining < 0 || index < 0 || len(seen) >= 10000 {
				return false
			}
			seen[key] = item
		}
	}
	return true
}

func simpleSearchFold(r rune) rune {
	smallest := r
	for n := unicode.SimpleFold(r); n != r; n = unicode.SimpleFold(n) {
		if n < smallest {
			smallest = n
		}
	}
	return smallest
}
