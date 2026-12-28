package upstreamlock

// SyncthingHistory is limited to the recorded offline review. No actor,
// invocation, device or local identity is part of this projection.
type SyncthingHistory struct {
	StatementBytes                            int
	ExtractDigest                             string
	Materials, PublisherSignature, Provenance string
}

// HistoricalSyncthingReview checks the current embedded release chain against
// the #240 capture. It never treats the extract as original statement bytes.
func HistoricalSyncthingReview(m SyncthingMetadata) (SyncthingHistory, error) {
	pinned, err := SyncthingSnapshot()
	if err != ErrDigestOnly || pinned != m {
		return SyncthingHistory{}, badStatement
	}
	return historicalSyncthing(m, statementSize, statementFields)
}

func historicalSyncthing(m SyncthingMetadata, size int, extract []byte) (SyncthingHistory, error) {
	// Pin the original receipt independently of future descriptor refreshes.
	if size != 22237 || m.PredicateDigest != "sha256:76badc1695c6073ed0571ea254a853bb0106990cfc164a87fee3c20727c4637e" ||
		m.ManifestDigest != "sha256:a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5" ||
		len(extract) > statementSize || sum(extract) != extractDigest {
		return SyncthingHistory{}, badStatement
	}
	claims, err := syncthingClaims(m, statementObject(extract))
	if err != ErrDigestOnly || claims.Materials != "incomplete" || claims.PublisherSignature != "not-verified" || claims.Provenance != "unproven" {
		return SyncthingHistory{}, badStatement
	}
	return SyncthingHistory{StatementBytes: size, ExtractDigest: extractDigest, Materials: claims.Materials, PublisherSignature: claims.PublisherSignature, Provenance: claims.Provenance}, ErrDigestOnly
}
