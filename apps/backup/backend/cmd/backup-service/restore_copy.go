//go:build linux

package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"net/url"
	"os"
)

const copyLimit = 8 << 20

func copyEligible(j job, kind string) bool {
	return (kind == "" || kind == "file") && j.Kind == "backup" && j.Status == "succeeded" && j.Snapshot != "" && j.ContentSHA256 != nil && len(*j.ContentSHA256) == 64
}

func (s *service) validCopyRequest(r *http.Request, q url.Values) bool {
	id := s.id
	if id == "" {
		id = legacyPlanID
	}
	for _, key := range []string{"plan", "snapshot", "source", "copy"} {
		if len(q[key]) != 1 || q.Get(key) == "" {
			return false
		}
	}
	return r.Method == http.MethodGet && r.Header.Get("Range") == "" && len(q) == 4 && q.Get("plan") == id && q.Get("copy") == "1"
}

// Only after the ordinary snapshot-time comparison passes. Keep the stored
// digest private. This separate transfer checksum is not an access token.
func copyHeaders(ctx context.Context, w http.ResponseWriter, f *os.File) error {
	h := sha256.New()
	io.WriteString(h, "usecloud-copy-v1\x00")
	if _, err := io.Copy(h, f); err != nil {
		return err
	}
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	w.Header().Set("X-Usecloud-Copy-SHA256", hex.EncodeToString(h.Sum(nil)))
	return nil
}
