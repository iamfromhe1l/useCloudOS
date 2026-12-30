package platform

import (
	"testing"
	"time"
)

func TestHistoryRevision(t *testing.T) {
	for _, v := range []string{"", "01", "-1", "+1", " 1", "1.0", "9223372036854775808"} {
		if _, ok := historyNumber(v); ok {
			t.Errorf("accepted %q", v)
		}
	}
	for _, v := range []string{"0", "21", "9223372036854775807"} {
		if _, ok := historyNumber(v); !ok {
			t.Errorf("rejected %q", v)
		}
	}
}

func TestDecisionChain(t *testing.T) {
	now := time.Now()
	at := now.Add(-2 * time.Hour)
	expired := now.Add(-time.Hour)
	future := now.Add(time.Hour)
	invalid := time.Date(10000, 1, 1, 0, 0, 0, 0, time.UTC)
	first, ok := nextDecision(decisionEvent{}, 0, at, &expired, now)
	if !ok || first.Action != "approved" {
		t.Fatal("expired history")
	}
	renewed, ok := nextDecision(first, 1, now, &future, now)
	if !ok || renewed.Action != "renewed" {
		t.Fatal("renewal after expiry")
	}
	revoked, ok := nextDecision(renewed, 2, now, nil, now)
	if !ok || revoked.Action != "revoked" || revoked.Expires != nil {
		t.Fatal("terminal decision")
	}
	for _, tc := range []struct {
		prev   decisionEvent
		rev    int64
		when   time.Time
		expiry *time.Time
	}{
		{decisionEvent{}, 0, at, nil}, {first, 1, at, &expired}, {first, 1, now, &expired},
		{first, 1, at.Add(-time.Second), &future}, {first, 1, future, nil}, {first, 1, now, &invalid},
		{revoked, 3, now, nil}, {revoked, 3, now, &invalid},
	} {
		if _, ok := nextDecision(tc.prev, tc.rev, tc.when, tc.expiry, now); ok {
			t.Error("accepted invalid decision")
		}
	}
}
