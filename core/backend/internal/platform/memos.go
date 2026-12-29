package platform

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"path"
	"time"

	"usecloudos/backend/internal/apppackage/upstreamlock"
)

const memosPath = "/api/v1/store/candidates/memos"

type memosMetadata struct {
	Release        string `json:"release"`
	Source         string `json:"source"`
	Revision       string `json:"revision"`
	PublishedAt    string `json:"publishedAt"`
	Platform       string `json:"platform"`
	License        string `json:"license"`
	Repository     string `json:"repository"`
	Tag            string `json:"tag"`
	IndexDigest    string `json:"indexDigest"`
	ManifestDigest string `json:"manifestDigest"`
	LinkedDigest   string `json:"linkedDigest"`
	Descriptor     string `json:"descriptor"`
}

type memosProposal struct {
	Services    int    `json:"services"`
	DataTarget  string `json:"dataTarget"`
	Database    string `json:"database"`
	Port        int    `json:"port"`
	LAN         string `json:"lan"`
	Login       string `json:"login"`
	SharedMount bool   `json:"sharedMount"`
	FamilyMount bool   `json:"familyMount"`
	Egress      string `json:"egress"`
}

type memosView struct {
	Metadata      memosMetadata `json:"metadata"`
	Digest        string        `json:"digest"`
	Statement     string        `json:"statement"`
	Provenance    string        `json:"provenance"`
	Signature     string        `json:"signature"`
	Package       *string       `json:"package"`
	Publisher     *string       `json:"publisher"`
	Approval      string        `json:"approval"`
	Installation  string        `json:"installation"`
	Proposed      memosProposal `json:"proposed"`
	Placement     string        `json:"placement"`
	Startup       string        `json:"startup"`
	Network       string        `json:"network"`
	Runtime       string        `json:"runtime"`
	Backup        string        `json:"backup"`
	RecoveryTrial string        `json:"recoveryTrial"`
}

// Pin the complete display projection independently of the upstream reader.
// A linked descriptor alone cannot establish what the statement says.
func displayMemos(m upstreamlock.MemosMetadata) (memosView, bool) {
	metadata := memosMetadata{Release: m.Release, Source: m.Source, Revision: m.Revision, PublishedAt: m.PublishedAt,
		Platform: m.Platform, License: m.License, Repository: m.Repository, Tag: m.Tag,
		IndexDigest: m.IndexDigest, ManifestDigest: m.ManifestDigest, LinkedDigest: m.LinkedDigest, Descriptor: "slsa-v1-linked"}
	raw, err := json.Marshal(metadata)
	sum := sha256.Sum256(raw)
	if err != nil || hex.EncodeToString(sum[:]) != "3dac05058a4e92909de08136f1bc774fe06bf7c81c1a5a33767d3e0343672e8c" {
		return memosView{}, false
	}
	return memosView{Metadata: metadata, Digest: "metadata-match-only", Statement: "unread", Provenance: "unproven", Signature: "not-verified",
		Approval: "none", Installation: "blocked",
		Proposed:  memosProposal{Services: 1, DataTarget: "/var/opt/memos", Database: "sqlite", Port: 5230, LAN: "default-off", Login: "upstream-own", Egress: "default-off"},
		Placement: "unsupported-target", Startup: "unverified-capability", Network: "unknown", Runtime: "unknown", Backup: "unknown", RecoveryTrial: "not-performed"}, true
}
func (h HTTP) memosEvidence(read func() (upstreamlock.MemosMetadata, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")

		fail := func(code int) { JSON(w, code, map[string]string{"status": "unconfirmed"}) }
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", "GET")
			fail(405)
			return
		}
		if r.URL.Path != memosPath || r.URL.EscapedPath() != memosPath || r.URL.RawQuery != "" || r.URL.ForceQuery || r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 {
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
		view, matched := displayMemos(metadata)
		last, end, ok := h.Auth.CurrentAdminSessionDeadline(ctx)
		if !ok || first != last || ctx.Err() != nil || !time.Now().Before(deadline) || !time.Now().Before(end) {
			fail(403)
			return
		}
		if err != upstreamlock.ErrDigestOnly || !matched {
			fail(503)
			return
		}
		JSON(w, 200, view)
	}
}

// ServeMux otherwise redirects repeated separators or dot segments before
// authentication. Do not turn an alias into a second candidate request.
func rejectMemosAliases(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if path.Clean(r.URL.Path) == memosPath {
			w.Header().Set("Cache-Control", "no-store")
			if r.URL.Path != memosPath || r.URL.EscapedPath() != memosPath {
				JSON(w, 400, map[string]string{"status": "unconfirmed"})
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
