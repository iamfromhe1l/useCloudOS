# Restore trial freshness

The two household captures use the Core shell in Chromium with synthetic HTTP
responses. Starting from the Store listing for installed Files, review publisher
and requested access, open Files and move Receipts and Notes.txt to Archive.
Check both entries in Archive and open Backup from Home. The selected Backup
snapshot is a separate fixture. No backup of the moved items is implied.

1. Select a restore point with a recorded successful trial and verified content.
2. Open Activity, return HTTP 503 for the selected plan state GET, then return to Restore.
3. Check that the selected date remains, the current status is unknown and the
   checksum refers only to the recorded trial. No new trial or download starts.
4. Keep the read pending or return an unknown operation. Do not promote the old
   result. On a fresh read, show the newest matching trial, including a failure
   ahead of a previous success. A later verified success can show its checksum.

The standalone captures come from the regression in
[restore-friendly.mjs](../../frontend/tests/restore-friendly.mjs). From the
repository root with the workspace dependencies and Chromium available, run:

```sh
npm run build -w @usecloud/backup
mkdir -p /tmp/backup-trial-captures
USECLOUD_BACKUP_SCREENSHOTS=/tmp/backup-trial-captures node apps/backup/frontend/tests/restore-friendly.mjs
```

The tests simulate trial responses. They do not verify real file contents,
perform a recovery or qualify a native installation.
