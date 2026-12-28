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
		name                string
		pin, session, delay time.Duration
		want                review.ReviewState
	}{
		{"session still valid", time.Minute, time.Second, time.Second - time.Nanosecond, review.ReviewSigned},
		{"session expires during authorization", time.Minute, time.Second, time.Second, review.ReviewUnknown},
		{"session already elapsed on return", time.Minute, time.Second, 2 * time.Second, review.ReviewUnknown},
		{"current", time.Second, time.Minute, time.Second - time.Nanosecond, review.ReviewSigned},
		{"pin expires during authorization", time.Second, time.Minute, time.Second, review.ReviewUnknown},
		{"archive expires first", time.Minute, time.Minute, 5 * time.Second, review.ReviewUnknown},
		{"past expiry", time.Second, time.Minute, 2 * time.Second, review.ReviewUnknown},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				unknown := review.ProjectCandidate("example", "1.0.0", nil)
				result := archiveResult{projection: unknown, expires: archiveDeadline(time.Now(), time.Now().Add(tc.pin))}
				result.projection.Package = review.ReviewSigned
				w := httptest.NewRecorder()
				calls := 0
				result.respond(w, t.Context(), func() (time.Time, bool) {
					calls++
					deadline := time.Now().Add(tc.session)
					time.Sleep(tc.delay) // Simulate a query that reports validity as of its start.
					return deadline, true
				})
				var got review.ReviewProjection
				if calls != 1 || w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &got) != nil || got.Package != tc.want || got.Production != review.ReviewBlocked {
					t.Fatalf("checks=%d HTTP=%d package=%s want=%s", calls, w.Code, got.Package, tc.want)
				}
			})
		})
	}
}
