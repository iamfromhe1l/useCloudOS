package platform

import (
	"encoding/json"
	"net/http/httptest"
	"testing"
	"testing/synctest"
	"time"

	review "usecloudos/backend/internal/appmanager/groupreview"
)

func TestArchiveFinalAuthorization(t *testing.T) {
	for _, tc := range []struct {
		name       string
		pin, delay time.Duration
		want       review.ReviewState
	}{
		{"current", time.Second, time.Second - time.Nanosecond, review.ReviewSigned},
		{"pin expires during authorization", time.Second, time.Second, review.ReviewUnknown},
		{"archive expires first", time.Minute, 5 * time.Second, review.ReviewUnknown},
		{"past expiry", time.Second, 2 * time.Second, review.ReviewUnknown},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				unknown := review.ProjectCandidate("example", "1.0.0", nil)
				result := archiveResult{projection: unknown, expires: archiveDeadline(time.Now(), time.Now().Add(tc.pin))}
				result.projection.Package = review.ReviewSigned
				w := httptest.NewRecorder()
				calls := 0
				result.respond(w, t.Context(), func() bool {
					calls++
					time.Sleep(tc.delay) // Virtual time only. The session remains valid.
					return true
				})
				var got review.ReviewProjection
				if calls != 1 || w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &got) != nil || got.Package != tc.want || got.Production != review.ReviewBlocked {
					t.Fatalf("checks=%d HTTP=%d package=%s want=%s", calls, w.Code, got.Package, tc.want)
				}
			})
		})
	}
}
