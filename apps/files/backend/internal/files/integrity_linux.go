package files

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path"
	"strconv"
	"strings"
	"time"
	"unicode"

	"golang.org/x/sys/unix"
)

const integrityInternal = "/_internal/integrity"
const integrityLimit = 128 << 20

type integritySelection struct {
	name     string
	size     int64
	modified time.Time
}

func (s *Service) integrity(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !sharedCheckAllowed(r) {
		failure(w, os.ErrPermission)
		return
	}
	if !validCheckEnvelope(r, integrityInternal, 3*4096+128) || len(r.Header.Values("Expect")) > 0 {
		failure(w, ErrPath)
		return
	}
	q, err := url.ParseQuery(r.URL.RawQuery)
	name, hidden := q.Get("path"), q.Get("hidden")
	size, e := strconv.ParseUint(q.Get("size"), 10, 53)
	m, tErr := time.Parse(time.RFC3339Nano, q.Get("modifiedAt"))
	if err != nil || len(q) != 4 || e != nil || strconv.FormatUint(size, 10) != q.Get("size") ||
		tErr != nil || m.UTC().Format(time.RFC3339Nano) != q.Get("modifiedAt") ||
		ValidatePath(name, false) != nil || strings.ContainsFunc(name, unicode.IsControl) ||
		(hidden != "0" && hidden != "1") || hidden == "0" && strings.Contains("/"+name, "/.") {
		failure(w, ErrPath)
		return
	}
	if size > integrityLimit {
		http.Error(w, "File exceeds check limit", 413)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	digest, busy := s.checkIntegrity(ctx, integritySelection{name, int64(size), m}, reopenPinned)
	if ctx.Err() != nil {
		duplicateInterrupted(w, ctx.Err())
		return
	}
	if busy {
		http.Error(w, "Check busy", 429)
		return
	}
	if digest == "" {
		http.Error(w, "File changed or unavailable", 409)
		return
	}
	body, _ := json.Marshal(struct {
		Selection string `json:"selection"`
		SHA256    string `json:"sha256"`
	}{q.Encode(), digest})
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write(body)
}

func (s *Service) checkIntegrity(ctx context.Context, in integritySelection, reopen memberOpener) (string, bool) {
	select {
	case s.usageSlot <- struct{}{}:
	default:
		return "", true
	}
	done := make(chan string, 1)
	go func() {
		digest := s.hashSelected(ctx, in, reopen)
		<-s.usageSlot
		done <- digest
	}()
	select {
	case <-ctx.Done():
		return "", false
	case digest := <-done:
		return digest, false
	}
}

// The listing supplies size and modification time, not an inode token.
// Pin identity for this read and check the current name and parent afterwards.
func (s *Service) hashSelected(ctx context.Context, in integritySelection, reopen memberOpener) string {
	if ctx.Err() != nil || in.size < 0 || in.size > integrityLimit {
		return ""
	}
	parent := path.Dir(in.name)
	if parent == "." {
		parent = ""
	}
	dir, err := s.open(parent, unix.O_PATH|unix.O_DIRECTORY, 0)
	if err != nil {
		return ""
	}
	defer dir.Close()
	before, err := stamp(dir, parent)
	if err != nil {
		return ""
	}
	probe, err := s.open(in.name, unix.O_PATH, 0)
	if err != nil {
		return ""
	}
	defer probe.Close()
	file, err := stamp(probe, in.name)
	if err != nil || !singleRegular(probe) || file.size != in.size || !time.Unix(file.modified.Unix()).Equal(in.modified) {
		return ""
	}
	scan := usageScan{svc: s, singleLinkOnly: true, stamps: []usageStamp{before, file}}
	if scan.recheck(ctx) != "" {
		return ""
	}
	h := sha256.New()
	if s.copyMember(ctx, file, h, reopen) != nil || scan.recheck(ctx) != "" || ctx.Err() != nil {
		return ""
	}
	return hex.EncodeToString(h.Sum(nil))
}
