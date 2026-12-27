//go:build linux

package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Store exactly the stdin stream. Simulate a successful dump with silent
// damage, independently of Restic's own repository integrity protections.
const contentFixture = `#!/bin/sh
set -eu
case "$6" in
 init) ;;
 backup)
   cat > "$HOME/payload"
   echo '{"message_type":"summary","snapshot_id":"fixture"}' ;;
 ls)
   printf '{"message_type":"node","type":"file","path":"%s","size":%s}\n' "$9" "$(wc -c < "$HOME/payload")" ;;
 dump) cat "$HOME/payload" ;;
 *) exit 1 ;;
esac
`

func TestContentEvidenceAcrossReload(t *testing.T) {
	for _, kind := range []string{"file", "directory"} {
		t.Run(kind, func(t *testing.T) {
			s := newFixture(t)
			s.engine = filepath.Join(s.data, "fixture")
			write := func(name string, b []byte) {
				t.Helper()
				if err := os.WriteFile(name, b, 0700); err != nil {
					t.Fatal(err)
				}
			}
			write(s.engine, []byte(contentFixture))
			source := filepath.Join(s.root, "source")
			if kind == "directory" {
				if err := os.Mkdir(source, 0700); err != nil {
					t.Fatal(err)
				}
				source = filepath.Join(source, "inner.bin")
			}
			original := []byte("unique fixture\x00\xff")
			write(source, original)
			load := func() *planRegistry {
				t.Helper()
				r, err := loadPlans(s)
				if err != nil {
					t.Fatal(err)
				}
				return r
			}
			h := load().handler()
			plan := createTestPlan(t, h, fmt.Sprintf(`{"source":"source","sourceKind":"%s"}`, kind))
			id := waitForSnapshot(t, h, plan)
			write(source, []byte("later contents"))
			r := load()
			h = r.handler()
			service := r.plans[plan]
			payload := filepath.Join(service.data, "payload")
			data, err := os.ReadFile(payload)
			if err != nil {
				t.Fatal(err)
			}
			sum := fmt.Sprintf("%x", sha256.Sum256(data))
			if got := service.state.Jobs[0].ContentSHA256; got == nil || *got != sum {
				t.Fatal("missing or incorrect persisted digest")
			}
			for _, route := range []string{"/state?plan=" + plan, "/state?plans=1"} {
				res := serveBackup(h, "GET", route, "")
				if res.Code != 200 || strings.Contains(res.Body.String(), sum) || strings.Contains(res.Body.String(), "contentSHA256") {
					t.Fatal("private digest exposure or missing state")
				}
			}
			download := "/restore?plan=" + plan + "&snapshot=" + id
			trial := download + "&trial=1"
			check := func(verified bool) {
				t.Helper()
				res := serveBackup(h, "POST", trial, "{}")
				var result trialRestoreResult
				if res.Code != 200 || json.Unmarshal(res.Body.Bytes(), &result) != nil || result.ContentVerified != verified || result.Bytes != int64(len(data)) {
					t.Fatalf("trial %d: %s", res.Code, res.Body)
				}
				got := serveBackup(h, "GET", download, "")
				if got.Code != 200 || !bytes.Equal(got.Body.Bytes(), data) {
					t.Fatalf("download %d", got.Code)
				}
			}
			check(true)
			if saved := load().plans[plan].state.Trials[0]; saved.Status != "succeeded" || saved.Result == nil || !saved.Result.ContentVerified {
				t.Fatal("verified result not persisted")
			}
			damaged := bytes.Clone(data)
			i := bytes.Index(damaged, original)
			if i < 0 {
				t.Fatal("missing original bytes")
			}
			damaged[i] ^= 1
			write(payload, damaged)
			for _, route := range []string{download, trial} {
				method := "GET"
				if route == trial {
					method = "POST"
				}
				res := serveBackup(h, method, route, "")
				if res.Code != 422 || !strings.Contains(res.Body.String(), errContentMismatch.Error()) || res.Header().Get("Content-Disposition") != "" {
					t.Fatalf("damage not rejected: %d %s", res.Code, res.Body)
				}
			}
			if saved := load().plans[plan].state.Trials[0]; saved.Status != "failed" || saved.Result != nil {
				t.Fatal("stale success after mismatch")
			}
			write(payload, data)
			check(true)
			// A legacy job has no independent baseline, even after repeated reads.
			service.state.Jobs[0].ContentSHA256 = nil
			if err := service.save(service.state); err != nil {
				t.Fatal(err)
			}
			h = load().handler()
			check(false)
			if load().plans[plan].state.Jobs[0].ContentSHA256 != nil {
				t.Fatal("legacy digest silently backfilled")
			}
		})
	}
}

func TestContentEvidenceReadFailure(t *testing.T) {
	empty := fmt.Sprintf("%x", sha256.Sum256(nil))
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if attempt := completedTrial(ctx, trialAttempt{}, &trialRestoreResult{ContentVerified: true}, nil); attempt.Status != "interrupted" || attempt.Result != nil {
		t.Fatal("cancelled before commit must not pass")
	}
	if result, err := checkStagedContent(context.Background(), strings.NewReader(""), 0, false, true, &empty); err != nil || !result.ContentVerified {
		t.Fatal("empty file must have a verified digest")
	}
	invalid := ""
	if _, err := checkStagedContent(context.Background(), strings.NewReader(""), 0, false, true, &invalid); !errors.Is(err, errContentMismatch) {
		t.Fatal("invalid digest treated as legacy")
	}
	for _, tc := range []struct {
		ctx    context.Context
		reader io.Reader
		want   error
	}{
		{ctx, strings.NewReader(""), context.Canceled},
		{context.Background(), brokenContentReader{}, io.ErrUnexpectedEOF},
	} {
		result, err := checkStagedContent(tc.ctx, tc.reader, 0, false, true, &empty)
		if !errors.Is(err, tc.want) || result.ContentVerified {
			t.Fatalf("read failure: %+v %v", result, err)
		}
	}
}

type brokenContentReader struct{}

func (brokenContentReader) Read([]byte) (int, error) { return 0, io.ErrUnexpectedEOF }
