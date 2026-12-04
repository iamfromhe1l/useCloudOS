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
