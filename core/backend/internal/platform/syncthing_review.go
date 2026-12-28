package platform

import "usecloudos/backend/internal/apppackage/upstreamlock"

const syncthingReviewProfile = `application/json; profile="syncthing-review-v2"`

type syncthingReviewView struct {
	syncthingView
	Profile  string       `json:"profile"`
	Review   syncReview   `json:"review"`
	Controls syncControls `json:"controls"`
}

type syncReview struct {
	StatementBytes     int    `json:"statementBytes"`
	ExtractDigest      string `json:"extractDigest"`
	Claims             string `json:"claims"`
	Materials          string `json:"materials"`
	PublisherSignature string `json:"publisherSignature"`
}

type syncControls struct {
	LayoutPlan string `json:"layoutPlan"`
	GUIPlan    string `json:"guiPlan"`
	GUIAccess  string `json:"guiAccess"`
	Config     string `json:"config"`
	Auth       string `json:"auth"`
	TLS        string `json:"tls"`
}

// Plan labels describe synthetic scope only. Neither a device nor a GUI
// authority is selected by viewing the candidate.
func displaySyncthingReview(m upstreamlock.SyncthingMetadata) (syncthingReviewView, error) {
	history, err := upstreamlock.HistoricalSyncthingReview(m)
	if err != upstreamlock.ErrDigestOnly {
		return syncthingReviewView{}, err
	}
	base := displaySyncthing(m)
	base.Statement = "historical-extract"
	base.Provenance = history.Provenance
	return syncthingReviewView{
		syncthingView: base, Profile: "syncthing-review-v2",
		Review:   syncReview{StatementBytes: history.StatementBytes, ExtractDigest: history.ExtractDigest, Claims: "partial-match", Materials: history.Materials, PublisherSignature: history.PublisherSignature},
		Controls: syncControls{LayoutPlan: "synthetic-only", GUIPlan: "synthetic-only", GUIAccess: "blocked", Config: "unknown", Auth: "unknown", TLS: "unknown"},
	}, err
}
