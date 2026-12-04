package database

import (
	"context"
	"time"
)

type UpdateHistoryEntry struct {
	OccurredAt time.Time `json:"occurredAt"`
	Result     string    `json:"result"`
}

func (d *Database) UpdateHistory(ctx context.Context, id string) ([]UpdateHistoryEntry, error) {
	rows, err := d.Pool.Query(ctx, `
SELECT created_at, result FROM audit_events
WHERE action = 'app.update' AND target = $1
  AND result IN ('success', 'rejected', 'rolled_back', 'recovery_required')
ORDER BY created_at DESC, id DESC LIMIT 20`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	entries := make([]UpdateHistoryEntry, 0, 20)
	for rows.Next() {
		var entry UpdateHistoryEntry
		if err := rows.Scan(&entry.OccurredAt, &entry.Result); err != nil {
			return nil, err
		}
		entry.OccurredAt = entry.OccurredAt.UTC()
		entries = append(entries, entry)
	}
	return entries, rows.Err()
}

// UpdateAttempt only confirms a unique result owned by the same administrator.
func (d *Database) UpdateAttempt(ctx context.Context, id, actor, attempt string) (string, error) {
	rows, err := d.Pool.Query(ctx, `
SELECT result FROM audit_events
WHERE action = 'app.update' AND target = $1 AND actor = $2 AND metadata->>'attempt' = $3
LIMIT 2`, id, actor, attempt)
	if err != nil {
		return "", err
	}
	defer rows.Close()
	result := ""
	if rows.Next() {
		if err := rows.Scan(&result); err != nil {
			return "", err
		}
		if !rows.Next() {
			switch result {
			case "success", "rolled_back", "rejected", "recovery_required":
				return result, rows.Err()
			}
		}
	}
	return "unknown", rows.Err()
}
