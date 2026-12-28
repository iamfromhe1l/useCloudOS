package platform

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"time"

	"usecloudos/backend/internal/apppackage/upstreamlock"
)

const paperlessPath = "/api/v1/store/candidates/paperless"

type paperlessPin struct {
	Repository     string  `json:"repository"`
	Tag            string  `json:"tag"`
	IndexDigest    string  `json:"indexDigest"`
	ManifestDigest string  `json:"manifestDigest"`
	LinkedDigest   *string `json:"linkedDigest"`
	Descriptor     string  `json:"descriptor"`
}

type paperlessMetadata struct {
	Release     string       `json:"release"`
	Source      string       `json:"source"`
	Revision    string       `json:"revision"`
	PublishedAt string       `json:"publishedAt"`
	Platform    string       `json:"platform"`
	Webserver   paperlessPin `json:"webserver"`
	DB          paperlessPin `json:"db"`
	Broker      paperlessPin `json:"broker"`
}

type paperlessProposal struct {
	WebData        string `json:"webData"`
	WebMedia       string `json:"webMedia"`
	Database       string `json:"database"`
	Broker         string `json:"broker"`
	LAN            string `json:"lan"`
	Consume        string `json:"consume"`
	Export         string `json:"export"`
	FilesMount     bool   `json:"filesMount"`
	FamilyMount    bool   `json:"familyMount"`
	SyncthingMount bool   `json:"syncthingMount"`
	Recovery       string `json:"recovery"`
}

type paperlessView struct {
	Metadata        paperlessMetadata `json:"metadata"`
	Digest          string            `json:"digest"`
	PostgresIndex   string            `json:"postgresIndex"`
	Statement       string            `json:"statement"`
	Provenance      string            `json:"provenance"`
	Signature       string            `json:"signature"`
	Package         *string           `json:"package"`
	Publisher       *string           `json:"publisher"`
	Approval        string            `json:"approval"`
	Installation    string            `json:"installation"`
	Proposed        paperlessProposal `json:"proposed"`
	OCRLanguagePack string            `json:"ocrLanguagePack"`
	RussianOCR      string            `json:"russianOCR"`
	Intake          string            `json:"intake"`
	Layout          string            `json:"layout"`
	Credentials     string            `json:"credentials"`
	GUI             string            `json:"gui"`
	Network         string            `json:"network"`
	Runtime         string            `json:"runtime"`
	Backup          string            `json:"backup"`
	RecoveryTrial   string            `json:"recoveryTrial"`
}

// Descriptor interpretations apply only to this reviewed trio. A new
// snapshot requires a deliberate review even if the HOLD reason is unchanged.
func displayPaperless(m upstreamlock.PaperlessMetadata) (paperlessView, bool) {
	if m.Webserver.Service != "webserver" || m.DB.Service != "db" || m.Broker.Service != "broker" {
		return paperlessView{}, false
	}
	pin := func(i upstreamlock.PaperlessImage, descriptor string) paperlessPin {
		p := paperlessPin{Repository: i.Repository, Tag: i.Tag, IndexDigest: i.IndexDigest, ManifestDigest: i.ManifestDigest, Descriptor: descriptor}
		if i.LinkedDigest != "" {
			p.LinkedDigest = &i.LinkedDigest
		}
		return p
	}
	metadata := paperlessMetadata{Release: m.Release, Source: m.Source, Revision: m.Revision, PublishedAt: m.PublishedAt, Platform: m.Platform,
		Webserver: pin(m.Webserver, "slsa-v1-linked"), DB: pin(m.DB, "legacy-index-link-only"), Broker: pin(m.Broker, "none-observed")}
	b, err := json.Marshal(metadata)
	sum := sha256.Sum256(b)
	if err != nil || hex.EncodeToString(sum[:]) != "fca4d28539cc15ee66d798eea510c53b1aa69e09e9458b109506f267d06dfd0b" {
		return paperlessView{}, false
	}
	return paperlessView{Metadata: metadata, Digest: "metadata-match-only", PostgresIndex: "unsupported", Statement: "unread", Provenance: "unproven", Signature: "not-verified",
		Approval: "none", Installation: "blocked",
		Proposed: paperlessProposal{WebData: "private-state-index", WebMedia: "private-originals-archives",
			Database: "private-durable", Broker: "private-separate", LAN: "default-off",
			Consume: "isolated-disposable-copies-only", Export: "isolated-restricted-staging",
			Recovery: "complete-export-same-version-restore-required"},
		OCRLanguagePack: "unknown", RussianOCR: "unverified", Intake: "unknown", Layout: "blocked",
		Credentials: "blocked", GUI: "blocked", Network: "unknown",
		Runtime: "unknown", Backup: "unknown", RecoveryTrial: "not-performed"}, true
}
func (h HTTP) paperlessEvidence(read func() (upstreamlock.PaperlessMetadata, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")

		fail := func(code int) { JSON(w, code, map[string]string{"status": "unconfirmed"}) }
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", "GET")
			fail(405)
			return
		}
		if r.URL.Path != paperlessPath || r.URL.EscapedPath() != paperlessPath || r.URL.RawQuery != "" || r.URL.ForceQuery || r.ContentLength != 0 || len(r.TransferEncoding) != 0 {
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
		metadata, err := read()
		view, matched := displayPaperless(metadata)
		last, end, ok := h.Auth.CurrentAdminSessionDeadline(ctx)
		if !ok || first != last || ctx.Err() != nil || !time.Now().Before(deadline) || !time.Now().Before(end) {
			fail(403)
			return
		}
		if err != upstreamlock.ErrPaperlessProfile || !matched {
			fail(503)
			return
		}
		JSON(w, 200, view)
	}
}
