package platform

import (
	"context"
	"encoding/json/v2"
	"io"
	"mime"
	"net/http"
	"regexp"
	"strconv"
	"time"

	"github.com/Masterminds/semver/v3"
	"usecloudos/backend/internal/auth"
	pins "usecloudos/backend/internal/database/releasepins"
	"usecloudos/backend/internal/manifest"
)

const (
	releases   = "/api/v1/store/releases"
	listPins   = "GET " + releases
	pinPath    = releases + "/{app}/{version}"
	getPin     = "GET " + pinPath
	reviewPin  = getPin + "/review/{revision}"
	historyPin = getPin + "/history/{revision}"
	olderPin   = historyPin + "/before/{before}"
	approvePin = "POST " + pinPath + "/approve"
	renewPin   = "POST " + pinPath + "/renew"
	revokePin  = "POST " + pinPath + "/revoke"
)

var releaseUTC = regexp.MustCompile(`^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?Z$`)

type releaseView struct {
	App      string     `json:"app"`
	Version  string     `json:"version"`
	Revision string     `json:"revision"`
	Expires  *time.Time `json:"expires,omitempty"`
	Status   string     `json:"status"`
}

func (h HTTP) bindReleaseReviews(m *http.ServeMux) {
	slots := make(chan struct{}, 2)
	for _, route := range []string{listPins, getPin, reviewPin, historyPin, olderPin, approvePin, renewPin, revokePin} {
		m.HandleFunc(route, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			fail := func(code int) { JSON(w, code, map[string]string{"status": "unconfirmed"}) }
			ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
			defer cancel()
			session, ok := h.Auth.CurrentAdminSession(ctx)
			if !ok || h.Database == nil || h.Database.Pool != h.Auth.Pool {
				fail(403)
				return
			}
			if r.URL.RawQuery != "" || r.URL.ForceQuery || r.Method == "HEAD" || r.Method == "GET" && r.ContentLength != 0 {
				fail(400)
				return
			}
			app, version := r.PathValue("app"), r.PathValue("version")
			if route != listPins {
				if !manifest.ValidID(app) || len(version) > 128 {
					fail(400)
					return
				}
				v, err := semver.StrictNewVersion(version)
				if err != nil || v.String() != version {
					fail(400)
					return
				}
			}
			registry := &pins.Registry{Pool: h.Database.Pool}
			authorized := func() (time.Time, bool) {
				current, deadline, ok := h.Auth.CurrentAdminSessionDeadline(ctx)
				return deadline, ok && current == session
			}
			var result any
			switch route {
			case listPins, getPin:
				rows, partial, err := h.releaseList(ctx, app, version)
				if err != nil {
					fail(503)
					return
				}
				result = map[string]any{"items": rows, "partial": partial}
			case historyPin, olderPin:
				page, code := h.releaseHistory(ctx, app, version, r.PathValue("revision"), r.PathValue("before"))
				if code != 200 {
					fail(code)
					return
				}
				result = page
			case reviewPin:
				select {
				case slots <- struct{}{}:
					defer func() { <-slots }()
				default:
					fail(503)
					return
				}
				h.reviewArchive(ctx, registry, session, app, version, r.PathValue("revision")).respond(w, ctx, authorized)
				return
			default:
				if len(r.Header.Values("Origin")) != 1 || r.Header.Get("Origin") == "" || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
					fail(403)
					return
				}
				code := h.decideRelease(ctx, r, registry, session, app, version)
				if code != 204 {
					fail(code)
					return
				}
			}
			if deadline, ok := authorized(); !ok || !time.Now().Before(deadline) {
				fail(403)
				return
			}
			if result == nil {
				w.WriteHeader(204)
				return
			}
			JSON(w, 200, result)
		})
	}
}

// A revoked tuple stays visible but cannot be approved again. Never return
// its digests or publisher fingerprint. Exact lookup also covers list overflow.
func (h HTTP) releaseList(ctx context.Context, app, version string) ([]releaseView, bool, error) {
	rows, err := h.Database.Pool.Query(ctx, `SELECT p.app_id,p.version,coalesce(d.revision,0),
 coalesce(d.expires_at,p.expires_at),d.revision IS NOT NULL AND d.expires_at IS NULL,
 coalesce(d.expires_at,p.expires_at)<=clock_timestamp()
 FROM trusted_release_pins p LEFT JOIN LATERAL
 (SELECT revision,expires_at FROM release_pin_decisions WHERE app_id=p.app_id AND version=p.version ORDER BY revision DESC LIMIT 1) d ON true
 WHERE $1='' OR (p.app_id=$1 AND p.version=$2)
 ORDER BY p.app_id,p.version LIMIT 101`, app, version)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	out := []releaseView{}
	for rows.Next() {
		var v releaseView
		var expiry time.Time
		var rev int64
		var revoked, expired bool
		if err := rows.Scan(&v.App, &v.Version, &rev, &expiry, &revoked, &expired); err != nil {
			return nil, false, err
		}
		expiry = expiry.UTC()
		v.Expires = &expiry
		v.Revision = strconv.FormatInt(rev, 10)
		v.Status = "recorded"
		if expired {
			v.Status = "expired"
		}
		if revoked {
			v.Status = "revoked"
			v.Expires = nil
		}
		out = append(out, v)
	}
	if len(out) > 100 {
		return out[:100], true, rows.Err()
	}
	return out, false, rows.Err()
}

func (h HTTP) decideRelease(ctx context.Context, r *http.Request, reg *pins.Registry, s auth.SessionGeneration, app, version string) int {
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		return 415
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, 4097))
	var fields map[string]string
	if err != nil || len(raw) > 4096 || json.Unmarshal(raw, &fields) != nil {
		return 400
	}
	parse := func(key string) time.Time {
		value, err := time.Parse(time.RFC3339Nano, fields[key])
		if err != nil || !releaseUTC.MatchString(fields[key]) {
			return time.Time{}
		}
		return value.UTC()
	}
	current := func() bool { now, ok := h.Auth.CurrentAdminSession(ctx); return ok && now == s }
	if r.Pattern == approvePin {
		p := pins.ReleasePin{App: app, Version: version, ArchiveSHA256: fields["archiveSha256"], ContentSHA256: fields["contentSha256"], SignerKeyID: fields["signerKeyId"], Expires: parse("expires")}
		if len(fields) != 4 || !p.Valid() {
			return 400
		}
		if !current() {
			return 403
		}
		if reg.ApproveReleasePin(ctx, p) != nil {
			return 409
		}
		return 204
	}
	if r.Pattern != renewPin && r.Pattern != revokePin {
		return 400
	}
	renew := r.Pattern == renewPin
	rev, err := strconv.ParseInt(fields["revision"], 10, 64)
	old := parse("expires")
	if err != nil || rev < 0 || strconv.FormatInt(rev, 10) != fields["revision"] || old.IsZero() || renew && (len(fields) != 3 || !parse("until").After(old)) || !renew && len(fields) != 2 {
		return 400
	}
	// Resolve immutable fields server-side, including after publisher revocation.
	p := pins.ReleasePin{App: app, Version: version, Revision: rev, Expires: old}
	if h.Database.Pool.QueryRow(ctx, `SELECT archive_sha256,content_sha256,signer_key_id FROM release_pin_heads WHERE app_id=$1 AND version=$2 AND revision=$3 AND expires_at=$4`, app, version, rev, old).Scan(&p.ArchiveSHA256, &p.ContentSHA256, &p.SignerKeyID) != nil {
		return 409
	}
	if !current() {
		return 403
	}
	if renew {
		err = reg.RenewReleasePin(ctx, p, parse("until"))
	} else {
		err = reg.RevokeReleasePin(ctx, p)
	}
	if err != nil {
		return 409
	}
	return 204
}
