package platform

import (
	"context"
	"net/http"
	"regexp"
	"time"

	"usecloudos/backend/internal/apppackage/upstreamlock"
	"usecloudos/backend/internal/supplychain"
)

const supplyPath = "/api/v1/store/candidates/{app}/evidence/{service}"

// This key belongs to an upstream candidate, never a ZIP approval, installed
// app, image tag, OCI index, config object or attestation descriptor.
type imageSubject struct {
	App            string `json:"app"`
	Service        string `json:"service"`
	Version        string `json:"version"`
	Revision       string `json:"revision"`
	ManifestDigest string `json:"manifestDigest"`
	Platform       string `json:"platform"`
}

func candidateImage(app, service string) (imageSubject, bool) {
	switch app {
	case "jellyfin":
		if service == "main" {
			m, ok := upstreamlock.JellyfinSnapshot()
			return imageSubject{app, service, m.Release, m.Revision, m.ManifestDigest, m.Platform}, ok
		}
	case "syncthing":
		if service == "main" {
			m, err := upstreamlock.SyncthingSnapshot()
			return imageSubject{app, service, m.Release, m.Revision, m.ManifestDigest, m.Platform}, err == upstreamlock.ErrDigestOnly
		}
	case "paperless":
		m, err := upstreamlock.PaperlessSnapshot()
		if err == upstreamlock.ErrPaperlessProfile {
			for _, image := range []upstreamlock.PaperlessImage{m.Webserver, m.DB, m.Broker} {
				if service == image.Service {
					return imageSubject{app, service, m.Release, m.Revision, image.ManifestDigest, m.Platform}, true
				}
			}
		}
	}
	return imageSubject{}, false
}

// Only aggregates cross this boundary. Both independent observations must
// identify the same leaf. No source strings, vulnerabilities or raw config.
type severityCounts struct {
	Critical   int `json:"critical"`
	High       int `json:"high"`
	Medium     int `json:"medium"`
	Low        int `json:"low"`
	Negligible int `json:"negligible"`
	Unknown    int `json:"unknown"`
}
type fixCounts struct {
	Fixed    int `json:"fixed"`
	NotFixed int `json:"notFixed"`
	WontFix  int `json:"wontFix"`
	Unknown  int `json:"unknown"`
}
type supplyReport struct {
	ObservedAt      time.Time      `json:"observedAt"`
	DatabaseBuiltAt time.Time      `json:"databaseBuiltAt"`
	Incomplete      bool           `json:"incomplete"`
	PackageCount    int            `json:"packageCount"`
	MatchCount      int            `json:"matchCount"`
	Severity        severityCounts `json:"severity"`
	Fix             fixCounts      `json:"fix"`
}
type supplyView struct {
	Origin   string `json:"origin"`
	SBOMLink string `json:"sbomLink"`
	imageSubject
	Status string        `json:"status"`
	Report *supplyReport `json:"report,omitempty"`
}
type supplySnapshot struct {
	composition, scan          imageSubject
	sbomDigest, scanSBOMDigest string
	report                     supplyReport
}

// A source returns a request-local value copy plus a nonblocking generation
// check. Replacement and revocation invalidate the check even after an ABA.
// No production source, ingestion route, durable state or implicit scan.
type supplySource interface {
	lookup(context.Context, imageSubject) (supplySnapshot, func() bool)
}

var evidenceDigest = regexp.MustCompile(`^sha256:[a-f0-9]{64}$`)

func tally(total int, counts ...int) bool {
	for _, n := range counts {
		if n < 0 || n > total {
			return false
		}
		total -= n
	}
	return total == 0
}

func (s supplySnapshot) view(id imageSubject, now time.Time) supplyView {
	v := supplyView{imageSubject: id, Status: "unknown", Origin: "unproven", SBOMLink: "unknown"}
	r := s.report
	sev, fix := r.Severity, r.Fix
	if s.composition != id || s.scan != id || !evidenceDigest.MatchString(s.sbomDigest) || s.sbomDigest != s.scanSBOMDigest || s.sbomDigest == id.ManifestDigest {
		return v
	}
	v.SBOMLink = "matched"
	if r.PackageCount < 0 || r.PackageCount > supplychain.MaxPackages || r.MatchCount < 0 || r.MatchCount > supplychain.MaxFindings ||
		!tally(r.MatchCount, sev.Critical, sev.High, sev.Medium, sev.Low, sev.Negligible, sev.Unknown) ||
		!tally(r.MatchCount, fix.Fixed, fix.NotFixed, fix.WontFix, fix.Unknown) ||
		r.DatabaseBuiltAt.Year() < 1970 || r.ObservedAt.Year() < 1970 || r.DatabaseBuiltAt.IsZero() || r.DatabaseBuiltAt.After(r.ObservedAt) || r.ObservedAt.After(now) {
		return v
	}
	r.ObservedAt = r.ObservedAt.UTC()
	r.DatabaseBuiltAt = r.DatabaseBuiltAt.UTC()
	v.Status = "available"
	if now.Sub(r.DatabaseBuiltAt) > 5*24*time.Hour {
		v.Status = "stale"
	}
	r.Incomplete = true
	v.Report = &r
	return v
}

func (h HTTP) supplyEvidence(resolve func(string, string) (imageSubject, bool)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		fail := func(code int) { JSON(w, code, map[string]string{"status": "unconfirmed"}) }
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", "GET")
			fail(405)
			return
		}
		app, service := r.PathValue("app"), r.PathValue("service")
		if r.URL.EscapedPath() != "/api/v1/store/candidates/"+app+"/evidence/"+service || r.URL.RawQuery != "" || r.URL.ForceQuery || r.ContentLength != 0 || len(r.TransferEncoding) != 0 {
			fail(400)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		session, deadline, ok := h.Auth.CurrentAdminSessionDeadline(ctx)
		if !ok || !time.Now().Before(deadline) || h.Database == nil || h.Database.Pool != h.Auth.Pool {
			fail(403)
			return
		}
		id, ok := resolve(app, service)
		if !ok {
			fail(404)
			return
		}
		var snapshot supplySnapshot
		var current func() bool
		if h.supplySource != nil {
			snapshot, current = h.supplySource.lookup(ctx, id)
		}
		last, end, ok := h.Auth.CurrentAdminSessionDeadline(ctx)
		if !ok || session != last {
			fail(403)
			return
		}
		// Re-read only embedded metadata after the last potentially blocking SQL.
		final, valid := resolve(app, service)
		if !valid || final != id {
			fail(409)
			return
		}
		live := current != nil && current()
		now := time.Now()
		if ctx.Err() != nil || !now.Before(deadline) || !now.Before(end) {
			fail(403)
			return
		}
		if !live {
			snapshot = supplySnapshot{}
		}
		JSON(w, 200, snapshot.view(id, now))
	}
}
