package main

import "time"

type operationSummary struct {
	Part      int        `json:"part,omitempty"`
	Kind      string     `json:"kind"`
	Status    string     `json:"status"`
	StartedAt *time.Time `json:"startedAt,omitempty"`
}

// latestOperationSummary projects the most recent stored backup/check job
// (jobs are newest first) to a minimal status summary. It returns nil when
// there is no record. A stored running state is only reported as running
// when the caller has separately confirmed live execution via active.
func latestOperationSummary(jobs []job, active bool) *operationSummary {
	if len(jobs) == 0 {
		return nil
	}

	j := jobs[0]

	kind, status := "unknown", "unknown"
	switch j.Kind {
	case "backup", "check", subsetKind:
		kind = j.Kind
		switch j.Status {
		case "succeeded", "failed", "cancelled", "interrupted", "skipped":
			status = j.Status
		case "running":
			if active {
				status = "running"
			}
		}
	}

	summary := &operationSummary{
		Kind:   kind,
		Status: status,
	}
	if kind == subsetKind {
		summary.Part = j.Part
	}
	// A skipped schedule records when the missed window was noticed, not a start.
	if j.Status != "skipped" && !j.Time.IsZero() {
		t := j.Time.UTC()
		summary.StartedAt = &t
	}
	return summary
}
