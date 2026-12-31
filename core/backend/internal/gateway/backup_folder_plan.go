package gateway

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"strings"

	"usecloudos/backend/internal/registry"
)

const folderPlanInternal = "/internal/restore-folder-plan-v1"

func folderPlanRequested(q url.Values) bool {
	for k := range q {
		k = strings.TrimSpace(k)
		if strings.EqualFold(k, "folderPlan") || strings.EqualFold(k, "target") {
			return true
		}
	}
	return false
}

func validFolderPlan(r *http.Request, q url.Values) bool {
	if !validRestoreEnvelope(r, q, 9) || q.Get("folderPlan") != "1" || !subtreeSnapshot.MatchString(q.Get("snapshot")) || !subtreeRevision.MatchString(q.Get("revision")) ||
		!subtreePath(q.Get("folder")) || strings.Count(q.Get("folder"), "/") >= 63 || strings.Count(q.Get("target"), "/") >= 63 || !subtreePath(q.Get("target")) {
		return false
	}
	for field := range strings.SplitSeq(r.URL.RawQuery, "&") {
		key, _, _ := strings.Cut(field, "=")
		if !q.Has(key) {
			return false
		}
	}
	for part := range strings.SplitSeq(q.Get("target"), "/") {
		if strings.HasPrefix(part, ".") {
			return false
		}
	}
	return true
}

type folderPlanReport struct {
	Plan        string `json:"plan"`
	Source      string `json:"source"`
	Snapshot    string `json:"snapshot"`
	Revision    string `json:"revision"`
	Folder      string `json:"folder"`
	Target      string `json:"target"`
	Complete    bool   `json:"complete"`
	Files       int    `json:"files"`
	Directories int    `json:"directories"`
	Bytes       int64  `json:"bytes"`
}

func validFolderReport(body []byte, q url.Values) bool {
	var v folderPlanReport
	if json.Unmarshal(body, &v) != nil || !v.Complete || v.Plan != q.Get("plan") || v.Source != q.Get("source") ||
		v.Snapshot != q.Get("snapshot") || v.Revision != q.Get("revision") || v.Folder != q.Get("folder") || v.Target != q.Get("target") ||
		v.Directories < 1 || v.Directories > 256 || v.Files < 0 || v.Files > 256-v.Directories || v.Bytes < 0 || v.Bytes > maxEntryBytes || v.Files == 0 && v.Bytes != 0 {
		return false
	}
	canonical, err := json.Marshal(v)
	return err == nil && bytes.Equal(canonical, body)
}

func (g Gateway) backupFolderPlan(w http.ResponseWriter, r *http.Request, q url.Values, pin registry.Application, tr *http.Transport) {
	if !validFolderPlan(r, q) {
		Error(w, 400, "INVALID_QUERY", "Invalid folder preview")
		return
	}
	g.servePinnedRestore(w, r, q, pin, tr, stagedRestore{
		route: folderPlanInternal, media: "application/json", limit: 64 << 10, code: "FOLDER_PLAN_UNAVAILABLE", message: "Folder preview unavailable",
		validate: func(ctx context.Context, b []byte) bool { return ctx.Err() == nil && validFolderReport(b, q) },
	})
}
