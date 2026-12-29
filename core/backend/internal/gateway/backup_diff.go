package gateway

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/url"

	"golang.org/x/text/cases"
	"golang.org/x/text/unicode/norm"
	"usecloudos/backend/internal/registry"
)

const diffInternal = "/internal/restore-diff-v1"

func validDiffRequest(r *http.Request, q url.Values) bool {
	return validRestoreEnvelope(r, q, 9) && q.Get("diff") == "1" &&
		subtreeSnapshot.MatchString(q.Get("from")) && subtreeSnapshot.MatchString(q.Get("to")) && q.Get("from") != q.Get("to") &&
		subtreeRevision.MatchString(q.Get("fromRevision")) && subtreeRevision.MatchString(q.Get("toRevision")) && q.Get("fromRevision") != q.Get("toRevision")
}

func (g Gateway) backupDiff(w http.ResponseWriter, r *http.Request, q url.Values, pin registry.Application, tr *http.Transport) {
	if !validDiffRequest(r, q) {
		w.Header().Set("Cache-Control", "no-store")
		Error(w, 400, "INVALID_QUERY", "Invalid snapshot comparison")
		return
	}
	g.serveStagedRestore(w, r, q, pin, tr, stagedRestore{
		route: diffInternal, media: "application/json", limit: maxComparisonBody,
		code: "DIFF_UNAVAILABLE", message: "Snapshot comparison unavailable",
		validate: func(ctx context.Context, b []byte) bool { return ctx.Err() == nil && validDiffResponse(b, q) },
	})
}

type diffCounts struct {
	Added       int `json:"added"`
	Removed     int `json:"removed"`
	Changed     int `json:"changed"`
	TypeChanged int `json:"typeChanged"`
	Unchanged   int `json:"unchanged"`
}

type diffChange struct {
	Path     string `json:"path"`
	Status   string `json:"status"`
	FromKind string `json:"fromKind,omitempty"`
	FromSize *int64 `json:"fromSize,omitempty"`
	ToKind   string `json:"toKind,omitempty"`
	ToSize   *int64 `json:"toSize,omitempty"`
}

type diffReport struct {
	Plan         string       `json:"plan"`
	Source       string       `json:"source"`
	From         string       `json:"from"`
	FromRevision string       `json:"fromRevision"`
	To           string       `json:"to"`
	ToRevision   string       `json:"toRevision"`
	Complete     bool         `json:"complete"`
	Summary      diffCounts   `json:"summary"`
	Changes      []diffChange `json:"changes"`
}

const maxDiffBytes int64 = 1 << 30

func validDiffEntry(kind string, size *int64) bool {
	return size != nil && *size >= 0 && *size <= maxDiffBytes && (kind == "file" || kind == "directory" && *size == 0)
}

func (c *diffCounts) count(row diffChange) bool {
	switch row.Status {
	case "added":
		c.Added++
		return row.FromKind == "" && row.FromSize == nil && validDiffEntry(row.ToKind, row.ToSize)
	case "removed":
		c.Removed++
		return row.ToKind == "" && row.ToSize == nil && validDiffEntry(row.FromKind, row.FromSize)
	case "changed":
		c.Changed++
		return row.FromKind == "" && row.ToKind == "" && validDiffEntry("file", row.FromSize) && validDiffEntry("file", row.ToSize) &&
			(*row.FromSize != 0 || *row.ToSize != 0)
	case "typeChanged":
		c.TypeChanged++
		return row.FromKind != row.ToKind && validDiffEntry(row.FromKind, row.FromSize) && validDiffEntry(row.ToKind, row.ToSize)
	}
	return false
}

func validDiffResponse(body []byte, q url.Values) bool {
	var report diffReport
	if len(body) > maxComparisonBody || json.Unmarshal(body, &report) != nil || !report.Complete || report.Changes == nil || len(report.Changes) > 256 ||
		report.Plan != q.Get("plan") || report.Source != q.Get("source") || report.From != q.Get("from") || report.FromRevision != q.Get("fromRevision") || report.To != q.Get("to") || report.ToRevision != q.Get("toRevision") {
		return false
	}
	// Only the exact canonical projection may leave Core. This also rejects
	// duplicate, unknown, case-aliased, null and missing required fields.
	canonical, err := json.Marshal(report)
	if err != nil || !bytes.Equal(body, canonical) {
		return false
	}
	counts := diffCounts{Unchanged: report.Summary.Unchanged}
	if counts.Unchanged < 0 || counts.Unchanged > 10000 {
		return false
	}
	seen := map[string]bool{}
	fold := cases.Fold()
	last := ""
	budget := 64 << 10
	remaining := maxDiffBytes
	for _, row := range report.Changes {
		budget -= len(row.Path)
		if budget < 0 || row.Path <= last || !subtreePath(row.Path) || !counts.count(row) {
			return false
		}
		// Both snapshots share one budget. Only changed rows expose sizes;
		// the service checks the full archives, including unchanged entries.
		for _, size := range []*int64{row.FromSize, row.ToSize} {
			if size != nil {
				if *size > remaining {
					return false
				}
				remaining -= *size
			}
		}
		key := norm.NFC.String(fold.String(row.Path))
		if seen[key] {
			return false
		}
		seen[key] = true
		last = row.Path
	}
	common := counts.Unchanged + counts.Changed + counts.TypeChanged
	// The per-snapshot bounds imply at most 20,000 entries across both.
	return counts == report.Summary && common+counts.Added <= 10000 && common+counts.Removed <= 10000
}
