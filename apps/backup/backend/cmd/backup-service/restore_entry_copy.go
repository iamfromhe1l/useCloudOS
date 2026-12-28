//go:build linux

package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/url"
	"strconv"
	"strings"
	"unicode"
)

type entryCopyPoint struct {
	Snapshot string `json:"snapshot"`
	Revision string `json:"revision"`
}

// Called with s.mu held. Bind the private digest and repository to the
// reviewed plan without disclosing either. Never treat a revision as a grant.
func (s *service) entryCopyPoints() []entryCopyPoint {
	st := s.state
	if st.SourceKind != directorySource || st.Source == "" {
		return nil
	}
	counts := make(map[string]int)
	for _, j := range st.Jobs {
		counts[j.Snapshot]++
	}
	revision := s.retentionRevision(previewRetention(st.Jobs, st.KeepLast))
	var points []entryCopyPoint
	for _, j := range st.Jobs {
		if j.Kind != "backup" || j.Status != "succeeded" || j.Snapshot == "" || counts[j.Snapshot] != 1 || j.ContentSHA256 == nil || len(*j.ContentSHA256) != 64 {
			continue
		}
		digest, err := hex.DecodeString(*j.ContentSHA256)
		if err != nil || hex.EncodeToString(digest) != *j.ContentSHA256 {
			continue
		}
		h := sha256.New()
		if json.NewEncoder(h).Encode([]any{"entry-copy-v1", s.retentionEpoch, revision, s.id, st.Source, st.Destination, st.MediaID, j}) != nil {
			continue
		}
		points = append(points, entryCopyPoint{j.Snapshot, hex.EncodeToString(h.Sum(nil))})
	}
	return points
}

func (s *service) currentEntryCopy(q url.Values) bool {
	if q.Get("source") != s.state.Source {
		return false
	}
	for _, pt := range s.entryCopyPoints() {
		if pt.Snapshot == q.Get("snapshot") && pt.Revision == q.Get("revision") {
			return true
		}
	}
	return false
}

// file=. forces old single-entry readers to reject this request rather
// than falling back to a whole-archive download.
func validEntryCopy(q url.Values) bool {
	if len(q) != 8 || q.Get("copy") != "entry" || q.Get("file") != "." {
		return false
	}
	for _, key := range []string{"file", "entry", "size", "revision"} {
		if len(q[key]) != 1 {
			return false
		}
	}
	name := q.Get("entry")
	// The Files preview uses the complete original Shared-relative path.
	full := q.Get("source") + "/" + name
	if len(full) > 4096 || !validSnapshotPath(full) || strings.Contains(full, "%") || strings.IndexFunc(full, unicode.IsControl) >= 0 {
		return false
	}
	for component := range strings.SplitSeq(full, "/") {
		if len(component) > 255 || strings.HasPrefix(component, ".upload-") {
			return false
		}
	}
	size, err := strconv.ParseUint(q.Get("size"), 10, 63)
	return err == nil && strconv.FormatUint(size, 10) == q.Get("size") && len(q.Get("revision")) == 64 &&
		validSnapshotPath(name) && strings.Count(name, "/") < maxArchiveDepth
}
