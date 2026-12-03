//go:build linux

package main

import (
	"encoding/hex"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"time"
)

func (s *service) recoveryKit(w http.ResponseWriter, r *http.Request) {
	query, err := url.ParseQuery(r.URL.RawQuery)
	snapshot := query.Get("snapshot")
	if err != nil || len(query["snapshot"]) != 1 || len(query["plan"]) > 1 ||
		len(query) > 1 && (len(query) != 2 || !query.Has("plan")) || len(snapshot) != 64 {
		http.Error(w, "Choose a saved restore point.", http.StatusBadRequest)
		return
	}
	if _, err := hex.DecodeString(snapshot); err != nil {
		http.Error(w, "Choose a saved restore point.", http.StatusBadRequest)
		return
	}
	s.mu.Lock()
	var saved time.Time
	for _, j := range s.state.Jobs {
		if j.Kind == "backup" && j.Status == "succeeded" && j.Snapshot == snapshot {
			saved = j.Time
			break
		}
	}
	folder := s.state.SourceKind == directorySource
	s.mu.Unlock()
	if saved.IsZero() {
		http.Error(w, "Restore point not found.", http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{
		"filename": "usecloud-recovery-" + snapshot[:12] + ".md",
	}))
	writeRecoveryKit(w, snapshot, saved, folder)
}

func writeRecoveryKit(w io.Writer, snapshot string, saved time.Time, folder bool) {
	kind, stored, output := "Single file", "/protected-file", "restored-file"
	if folder {
		kind, stored, output = "Folder archive (TAR)", "/protected-directory.tar", "restored-folder.tar"
	}
	fmt.Fprintf(w, `# useCloudOS Backup recovery kit

- Snapshot: %s
- Backup started (UTC): %s
- Format: %s

## Before recovery

Use Restic 0.20.0 on a trusted machine with a POSIX shell. For a folder, also
use GNU tar. Keep a complete copy of the matching Restic repository and the
separately exported recovery password file. This guide contains neither.

Use a clean working directory. Put the repository copy in a subdirectory
named repository and the password file beside it as recovery-password.txt,
or replace those two example paths below. Keep them private. The commands
read the repository copy and place recovered data in a new private directory.
Run the block in a fresh shell so an error stops the remaining commands.

## Recover the selected version

`, snapshot, saved.UTC().Format(time.RFC3339), kind)
	fmt.Fprintln(w, "```sh")
	fmt.Fprintf(w, `set -euC
umask 077
repository='./repository'
password_file='./recovery-password.txt'
snapshot='%s'

restic_read() {
  restic --no-cache --no-lock -r "$repository" --password-file "$password_file" "$@"
}

restic_read snapshots "$snapshot"
restic_read ls "$snapshot" '%s'
out=$(mktemp -d './usecloud-recovery.XXXXXXXX')
restic_read dump "$snapshot" '%s' > "$out/%s"
`, snapshot, stored, stored, output)
	if folder {
		fmt.Fprint(w, `tar --list --file "$out/restored-folder.tar"
mkdir "$out/folder"
tar --extract --file "$out/restored-folder.tar" --directory "$out/folder" \
  --keep-old-files --no-same-owner --no-same-permissions
`)
	}
	_, _ = io.WriteString(w, "printf 'Recovered to %s\\n' \"$out\"\n")
	fmt.Fprintln(w, "```")
	fmt.Fprintln(w, "\nInspect recovered data before using it. If a command fails, treat any output as incomplete and use a fresh output directory on retry.")
	fmt.Fprint(w, "\n## Optional: check the whole repository\n\n"+
		"This diagnostic reads all stored data, including other snapshots. Run it\n"+
		"separately, using the same repository and password paths. Damage elsewhere\n"+
		"does not necessarily prevent recovery of the selected snapshot.\n\n"+
		"```sh\n"+
		"restic --no-cache --no-lock -r ./repository --password-file ./recovery-password.txt check --read-data\n"+
		"```\n")
}
