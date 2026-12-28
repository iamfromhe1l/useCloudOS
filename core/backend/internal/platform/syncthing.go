package platform

import (
	"context"
	"net/http"
	"time"

	"usecloudos/backend/internal/apppackage/upstreamlock"
)

const syncthingPath = "/api/v1/store/candidates/syncthing"

// Keep the wire fields explicit. Additions to the verifier are not public by default.
type syncMetadata struct {
	Release                   string `json:"release"`
	PublishedAt               string `json:"publishedAt"`
	Source                    string `json:"source"`
	Revision                  string `json:"revision"`
	Repository                string `json:"repository"`
	Tag                       string `json:"tag"`
	Platform                  string `json:"platform"`
	IndexDigest               string `json:"indexDigest"`
	ManifestDigest            string `json:"manifestDigest"`
	AttestationManifestDigest string `json:"attestationManifestDigest"`
	PredicateDigest           string `json:"predicateDigest"`
}

type syncProposal struct {
	PrivateState string `json:"privateState"`
	SyncFolder   string `json:"syncFolder"`
	GUI          string `json:"gui"`
	LAN          string `json:"lan"`
}

type syncthingView struct {
	Metadata              syncMetadata `json:"metadata"`
	Digest                string       `json:"digest"`
	SLSADescriptor        string       `json:"slsaDescriptor"`
	Statement             string       `json:"statement"`
	Provenance            string       `json:"provenance"`
	Package               *string      `json:"package"`
	Publisher             *string      `json:"publisher"`
	Approval              string       `json:"approval"`
	Installation          string       `json:"installation"`
	Layout                string       `json:"layout"`
	PeerTraffic           string       `json:"peerTraffic"`
	Device                string       `json:"device"`
	Mobile                string       `json:"mobile"`
	Placement             string       `json:"placement"`
	Runtime               string       `json:"runtime"`
	Network               string       `json:"network"`
	Backup                string       `json:"backup"`
	SyncIsBackup          bool         `json:"syncIsBackup"`
	DeletionsMayPropagate bool         `json:"deletionsMayPropagate"`
	Proposed              syncProposal `json:"proposed"`
}

// The proposal is independent of device, folder and runtime observations.
// It cannot represent a mount recipe or a decision to authorize a peer.
func displaySyncthing(m upstreamlock.SyncthingMetadata) syncthingView {
	return syncthingView{
		Metadata: syncMetadata{Release: m.Release, PublishedAt: m.PublishedAt, Source: m.Source, Revision: m.Revision,
			Repository: m.Repository, Tag: m.Tag, Platform: m.Platform, IndexDigest: m.IndexDigest, ManifestDigest: m.ManifestDigest,
			AttestationManifestDigest: m.AttestationManifestDigest, PredicateDigest: m.PredicateDigest},
		Digest: "metadata-match-only", SLSADescriptor: "linked", Statement: "unread", Provenance: "unproven",
		Approval: "none", Installation: "blocked", Layout: "blocked", PeerTraffic: "blocked",
		Device: "unknown", Mobile: "unknown", Placement: "unknown", Runtime: "unknown", Network: "unknown", Backup: "unknown",
		SyncIsBackup: false, DeletionsMayPropagate: true,
		Proposed: syncProposal{PrivateState: "retained", SyncFolder: "dedicated-rw-after-authorization", GUI: "separate", LAN: "default-off"},
	}
}

func (h HTTP) syncthingEvidence(read func() (upstreamlock.SyncthingMetadata, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Add("Vary", "Accept")
		fail := func(code int) { JSON(w, code, map[string]string{"status": "unconfirmed"}) }
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", "GET")
			fail(405)
			return
		}
		if r.URL.EscapedPath() != syncthingPath || r.URL.RawQuery != "" || r.URL.ForceQuery || r.ContentLength != 0 || len(r.TransferEncoding) != 0 {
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
		accept := r.Header.Values("Accept")
		extended := len(accept) == 1 && accept[0] == syncthingReviewProfile
		var review syncthingReviewView
		if extended && err == upstreamlock.ErrDigestOnly {
			review, err = displaySyncthingReview(metadata)
		}
		last, end, ok := h.Auth.CurrentAdminSessionDeadline(ctx)
		if !ok || first != last || ctx.Err() != nil || !time.Now().Before(deadline) || !time.Now().Before(end) {
			fail(403)
			return
		}
		if err != upstreamlock.ErrDigestOnly {
			fail(503)
			return
		}
		if extended {
			JSON(w, 200, review)
			return
		}
		JSON(w, 200, displaySyncthing(metadata))
	}
}
