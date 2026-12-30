package platform

import (
	"context"
	"slices"
	"strconv"
	"time"
)

const (
	historyPageSize = 20
	historyLimit    = 4096 // Includes the original approval. Never return a truncated chain.
)

type decisionEvent struct {
	Revision string     `json:"revision"`
	Action   string     `json:"action"`
	At       time.Time  `json:"at"`
	Expires  *time.Time `json:"expires,omitempty"`
}

type decisionPage struct {
	App        string          `json:"app"`
	Version    string          `json:"version"`
	Revision   string          `json:"revision"`
	Events     []decisionEvent `json:"events"`
	NextBefore string          `json:"nextBefore,omitempty"`
}

func historyNumber(raw string) (int64, bool) {
	n, err := strconv.ParseInt(raw, 10, 64)
	return n, err == nil && n >= 0 && strconv.FormatInt(n, 10) == raw
}

// Read one statement snapshot, including the off-page prefix and suffix.
// The indexed descending limit includes the actual head even on overflow.
// No actor, publisher, digest, session or archive material is selected.
func (h HTTP) releaseHistory(ctx context.Context, app, version, revision, before string) (decisionPage, int) {
	var none decisionPage
	head, ok := historyNumber(revision)
	if !ok {
		return none, 400
	}
	// Only accept exclusive cursors at exact page boundaries from this head.
	end := min(head, int64(historyLimit)) + 1
	if before != "" {
		end, ok = historyNumber(before)
		if !ok || end == 0 || end > head || (head-end+1)%historyPageSize != 0 {
			return none, 400
		}
	}
	rows, err := h.Database.Pool.Query(ctx, `
 SELECT revision,at_time,expires_at,statement_timestamp() FROM (
 SELECT 0::bigint AS revision,approved_at AS at_time,expires_at FROM trusted_release_pins
 WHERE app_id=$1 AND version=$2
 UNION ALL
 (SELECT revision,decided_at,expires_at FROM release_pin_decisions
 WHERE app_id=$1 AND version=$2 ORDER BY revision DESC LIMIT $3)
 ) history ORDER BY revision`, app, version, historyLimit)
	if err != nil {
		return none, 503
	}
	defer rows.Close()
	page := decisionPage{App: app, Version: version, Revision: revision}
	var previous decisionEvent
	var count int64
	for rows.Next() {
		var rev int64
		var at, now time.Time
		var expires *time.Time
		if rows.Scan(&rev, &at, &expires, &now) != nil || count >= historyLimit || rev != count {
			return none, 503
		}
		event, valid := nextDecision(previous, rev, at, expires, now)
		if !valid {
			return none, 503
		}
		if rev < end && rev >= end-historyPageSize {
			page.Events = append(page.Events, event)
		}
		previous = event
		count++
	}
	if rows.Err() != nil {
		return none, 503
	}
	if count == 0 {
		return none, 404
	}
	if count-1 != head {
		return none, 409
	}
	// The tables are append-only. Check the head again after consuming all rows,
	// before the outer handler revalidates the exact active admin session.
	var current int64
	if err := h.Database.Pool.QueryRow(ctx, `SELECT coalesce(max(revision),0) FROM release_pin_decisions WHERE app_id=$1 AND version=$2`, app, version).Scan(&current); err != nil {
		return none, 503
	}
	if current != head {
		return none, 409
	}
	slices.Reverse(page.Events)
	if oldest := page.Events[len(page.Events)-1].Revision; oldest != "0" {
		page.NextBefore = oldest
	}
	return page, 200
}

func nextDecision(prev decisionEvent, rev int64, at time.Time, expires *time.Time, now time.Time) (decisionEvent, bool) {
	e := decisionEvent{Revision: strconv.FormatInt(rev, 10), At: at.UTC(), Action: "approved"}
	if e.At.Year() < 1 || e.At.Year() > 9999 || at.After(now) {
		return decisionEvent{}, false
	}
	if rev > 0 {
		if prev.Expires == nil || at.Before(prev.At) {
			return decisionEvent{}, false
		}
		if expires == nil {
			e.Action = "revoked"
			return e, true
		}
		if !expires.After(*prev.Expires) {
			return decisionEvent{}, false
		}
		e.Action = "renewed"
	}
	if expires == nil || !expires.After(at) || expires.UTC().Year() > 9999 {
		return decisionEvent{}, false
	}
	utc := expires.UTC()
	e.Expires = &utc
	return e, true
}
