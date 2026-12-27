//go:build linux

package main

import (
	"encoding/hex"
	"fmt"
	"io"
	"time"
)

// Capture only display-safe facts while the plan lock is held. Never retain
// paths, other snapshot IDs, raw error messages or the private digest.
type kitEvidence struct {
	saved, exported, tested time.Time
	folder, latest          bool
	trial                   string
}

func recoveryEvidence(plan state, snapshot string, now time.Time) kitEvidence {
	e := kitEvidence{folder: plan.SourceKind == directorySource, exported: now, latest: true}
	// Jobs are newest first, as in the plan summary. A newer failure does
	// not replace a successful backup. Trial history is scoped per snapshot.
	for _, j := range plan.Jobs {
		if j.Kind != "backup" || j.Status != "succeeded" || j.Snapshot == "" {
			continue
		}
		if j.Snapshot != snapshot {
			e.latest = false
			continue
		}
		e.saved = j.Time
		for _, a := range plan.Trials {
			if a.Snapshot != snapshot {
				continue
			}
			e.tested = a.Time
			e.trial = kitTrial(a, j, e.folder, now)
			break
		}
		break
	}
	return e
}

func kitTrial(a trialAttempt, j job, folder bool, now time.Time) string {
	const unknown = "Result unconfirmed. Check this version again before relying on it."
	if a.Time.IsZero() || a.Time.Before(j.Time) || a.Time.After(now) {
		return unknown
	}
	switch a.Status {
	case "running":
		return "Recorded as running. No completed result was confirmed."
	case "failed":
		return "Failed. Resolve the problem and repeat the trial."
	case "interrupted":
		return "Interrupted. Repeat the trial."
	case "succeeded":
		r := a.Result
		if r == nil || r.Folder != folder || r.Bytes < 0 || r.Bytes > maxSource ||
			r.Files < 0 || r.Dirs < 0 || r.Dirs > maxArchiveEntries || r.Files > maxArchiveEntries-r.Dirs {
			return unknown
		}
		// Each TAR member needs a header in addition to the two end blocks.
		if (!folder && (r.Files != 0 || r.Dirs != 0)) ||
			(folder && (r.Bytes < int64(r.Files+r.Dirs+2)*512 || r.Bytes%512 != 0)) {
			return unknown
		}
		if !r.ContentVerified {
			return "Readability only. No snapshot-time SHA-256 match was recorded."
		}
		if j.ContentSHA256 == nil || len(*j.ContentSHA256) != 64 {
			return unknown
		}
		if _, err := hex.DecodeString(*j.ContentSHA256); err != nil {
			return unknown
		}
		return "The restored content matched the snapshot-time SHA-256 on this server."
	default:
		return unknown
	}
}

func (e kitEvidence) write(w io.Writer) {
	position := "An older successful backup. A newer version was already recorded."
	if e.latest {
		position = "Latest successful backup recorded when this guide was exported."
	}
	fmt.Fprintf(w, "## Saved history at export (%s UTC)\n\n- Selected version: %s\n", e.exported.UTC().Format("2006-01-02 15:04:05"), position)
	if e.trial == "" {
		fmt.Fprintln(w, "- No trial was recorded for this version.")
	} else {
		fmt.Fprintf(w, "- Last local trial for this version: %s\n", e.trial)
		if !e.tested.IsZero() {
			fmt.Fprintf(w, "- Trial started (UTC): %s\n", e.tested.UTC().Format(time.RFC3339))
		}
	}
	fmt.Fprint(w, `
This is historical evidence. Exporting this guide does not read the repository
or prove that you can recover from another machine.

## Check separately before relying on this guide

- [ ] Confirm that the snapshot above is the version you want. Export a new guide if the date changes.
- [ ] Confirm that a complete, separate repository copy contains this snapshot.
- [ ] Confirm that you have the matching recovery password stored separately.
- [ ] Test recovery on a trusted machine and compare the recovered data with the originals.
`)
}
