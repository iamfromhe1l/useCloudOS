package gateway

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/url"
	"path"
	"strings"
)

const (
	folderComparePublic  = "/folder-compare"
	folderComparePrivate = "/_internal/folder-compare"
	// FilesFolderComparePath also disables caching for pre-gateway denials.
	FilesFolderComparePath = "/api/apps/files" + folderComparePublic
)

func validFilesCheckEnvelope(r *http.Request, route string, maxBytes int) bool {
	raw := r.URL.RawQuery
	if r.Method != "GET" || r.URL.EscapedPath() != route || len(raw) > maxBytes || strings.Count(raw, "&") != 3 ||
		r.ContentLength != 0 || len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 {
		return false
	}
	for name := range r.Header {
		name = strings.ToLower(name)
		switch name {
		case "range", "expect", "upgrade", "transfer-encoding", "trailer":
			return false
		}
		if strings.HasPrefix(name, "if-") {
			return false
		}
	}
	for field := range strings.SplitSeq(raw, "&") {
		key, _, ok := strings.Cut(field, "=")
		if !ok || strings.Contains(key, "%") {
			return false
		}
	}
	return true
}

func validFolderCompareRequest(r *http.Request) bool {
	if !validFilesCheckEnvelope(r, FilesFolderComparePath, 6*4096+128) {
		return false
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(q) != 4 || len(q["left"]) != 1 || len(q["right"]) != 1 || len(q["hidden"]) != 1 || len(q["mode"]) != 1 {
		return false
	}
	left, right := q.Get("left"), q.Get("right")
	hidden, mode := q.Get("hidden"), q.Get("mode")
	return (hidden == "0" || hidden == "1") && (mode == "metadata" || mode == "content") &&
		duplicatePath(left, hidden == "1") && duplicatePath(right, hidden == "1") && left != right &&
		!strings.HasPrefix(left, right+"/") && !strings.HasPrefix(right, left+"/")
}

type folderSummary struct {
	OnlyLeft       int `json:"onlyLeft"`
	OnlyRight      int `json:"onlyRight"`
	SizeChanged    int `json:"sizeChanged"`
	ContentChanged int `json:"contentChanged"`
	TypeChanged    int `json:"typeChanged"`
	SameContent    int `json:"sameContent"`
	SameSize       int `json:"sameSize"`
	SameDirectory  int `json:"sameDirectory"`
}

type folderDifference struct {
	Path      string `json:"path"`
	Status    string `json:"status"`
	LeftKind  string `json:"leftKind,omitempty"`
	LeftSize  *int64 `json:"leftSize,omitempty"`
	RightKind string `json:"rightKind,omitempty"`
	RightSize *int64 `json:"rightSize,omitempty"`
}

type folderComparison struct {
	Left        string              `json:"left"`
	Right       string              `json:"right"`
	Hidden      bool                `json:"hidden"`
	Mode        string              `json:"mode"`
	Complete    bool                `json:"complete"`
	Reason      string              `json:"reason,omitempty"`
	Summary     *folderSummary      `json:"summary,omitempty"`
	Differences *[]folderDifference `json:"differences,omitempty"`
}

func folderCompareBody(body []byte, q url.Values) []byte {
	var v folderComparison
	if len(body) > duplicateMaxBody || json.Unmarshal(body, &v) != nil || v.Left != q.Get("left") || v.Right != q.Get("right") || v.Mode != q.Get("mode") || v.Hidden != (q.Get("hidden") == "1") {
		return nil
	}
	// Marshal exactly the closed projection. Reject extra, duplicate, missing,
	// differently cased or null fields, including inside individual rows.
	canonical, err := json.Marshal(v)
	if err != nil || !bytes.Equal(body, canonical) {
		return nil
	}
	if !v.Complete {
		if v.Summary != nil || v.Differences != nil {
			return nil
		}
		switch v.Reason {
		case "limit", "changed", "unsupported", "unavailable":
			return canonical
		}
		return nil
	}
	if v.Reason != "" || v.Summary == nil || v.Differences == nil || !v.validTotals() {
		return nil
	}
	return canonical
}

func validFolderItem(kind string, size *int64) bool {
	return size != nil && *size >= 0 && *size <= 1<<53-1 && (kind == "file" || kind == "directory" && *size == 0)
}

func (v folderComparison) validTotals() bool {
	s := *v.Summary
	if len(*v.Differences) > 256 || s.SameDirectory < 0 || s.SameDirectory > 5000 || s.SameSize < 0 || s.SameSize > 500 || s.SameContent < 0 || s.SameContent > 500 {
		return false
	}
	if v.Mode == "metadata" && (s.SameContent != 0 || s.ContentChanged != 0) || v.Mode == "content" && s.SameSize != 0 {
		return false
	}
	// Count entries on both sides. Unchanged pairs have no individual
	// sizes or names, so their actual read budget is enforced by Files.
	observed := folderSummary{SameDirectory: s.SameDirectory, SameSize: s.SameSize, SameContent: s.SameContent}
	files := 2 * (s.SameContent + s.SameSize)
	visited := files + 2*s.SameDirectory
	remaining := int64(128 << 20)
	logicalRemaining := int64(1<<53 - 1)
	names := 64 << 10
	// Sorted paths put every explicit parent before its descendants.
	// An omitted parent must be a directory common to both trees.
	parents := make(map[string]folderDifference)
	commonDirs := make(map[string]bool)
	last := ""
	for _, d := range *v.Differences {
		names -= len(d.Path)
		// Files can visit files at depth 32 but cannot descend into another directory.
		depth := strings.Count(d.Path, "/")
		if names < 0 || d.Path <= last || !duplicatePath(d.Path, v.Hidden) || depth > 32 ||
			depth == 32 && (d.LeftKind == "directory" || d.RightKind == "directory") {
			return false
		}
		// Both trees share the logical byte budget, independently of hash reads.
		for _, size := range []*int64{d.LeftSize, d.RightSize} {
			if size != nil {
				if *size < 0 || *size > logicalRemaining {
					return false
				}
				logicalRemaining -= *size
			}
		}
		last = d.Path
		left, right := d.Status != "onlyRight", d.Status != "onlyLeft"
		if left && len(v.Left)+1+len(d.Path) > 4096 || right && len(v.Right)+1+len(d.Path) > 4096 {
			return false
		}
		for parent := path.Dir(d.Path); parent != "."; parent = path.Dir(parent) {
			if entry, ok := parents[parent]; ok {
				if left && entry.LeftKind != "directory" || right && entry.RightKind != "directory" {
					return false
				}
				// Its own ancestors were already checked when this entry was seen.
				break
			}
			commonDirs[parent] = true
			if len(commonDirs) > s.SameDirectory {
				return false
			}
			left, right = true, true
		}
		parents[d.Path] = d
		switch d.Status {
		case "onlyLeft":
			if !validFolderItem(d.LeftKind, d.LeftSize) || d.RightKind != "" || d.RightSize != nil {
				return false
			}
			observed.OnlyLeft++
			visited++
			if d.LeftKind == "file" {
				files++
			}
		case "onlyRight":
			if !validFolderItem(d.RightKind, d.RightSize) || d.LeftKind != "" || d.LeftSize != nil {
				return false
			}
			observed.OnlyRight++
			visited++
			if d.RightKind == "file" {
				files++
			}
		case "typeChanged":
			if !validFolderItem(d.LeftKind, d.LeftSize) || !validFolderItem(d.RightKind, d.RightSize) || d.LeftKind == d.RightKind {
				return false
			}
			observed.TypeChanged++
			visited += 2
			files++
		case "sizeChanged", "contentChanged":
			if d.LeftKind != "" || d.RightKind != "" || !validFolderItem("file", d.LeftSize) || !validFolderItem("file", d.RightSize) {
				return false
			}
			leftSize, rightSize := *d.LeftSize, *d.RightSize
			if d.Status == "sizeChanged" {
				if leftSize == rightSize {
					return false
				}
				observed.SizeChanged++
			} else {
				if leftSize == 0 || leftSize != rightSize || leftSize > remaining/2 {
					return false
				}
				remaining -= 2 * leftSize
				observed.ContentChanged++
			}
			visited += 2
			files += 2
		default:
			return false
		}
	}
	return observed == s && files <= 1000 && visited <= 10000
}
