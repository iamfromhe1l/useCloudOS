# Offline comparison of retained app areas

[Ownership](group-data-ownership.md) checks retained identity across lifecycle
steps. Settings migration inventory (#196) identifies recovery gaps. Backup
trial evidence (#211) concerns a selected snapshot and restore-copy concerns
a single Shared file. None of those results proves that a separate copy
covers every required area of one reviewed app installation.

## Internal Linux exercise

The [recoveryreview package](../../core/backend/internal/appmanager/recoveryreview)
has no production adapter, route, storage grant or registry writer. Its only
caller is a synthetic fixture. Run from core/backend with
`go test -race -count=1 ./internal/appmanager/recoveryreview`.

1. An independent Authority supplies a coherent server-side decision, full
   registry and roots, reviewed group declaration and area requirements,
   previously retained DataIdentity and an open private scratch directory.
   The authority must bind that directory to this exercise and ensure
   exclusive, quiescent staging. Never derive this decision from an archive
   or request. No registry path is opened.
2. Capture takes the expected instance and revision separately. It reruns
   PlanServiceData, CheckPlacement and retained continuity. It also checks
   publisher revocation and registry revision. The latter alone misses
   changes to grants and paths. Capture reads source/<lowercase area ID hex>/
   and keeps an opaque in-memory manifest of relative entries, sizes,
   SHA-256 and source object identities. No external manifest is parsed.
3. The test harness creates new files exclusively under restored/ in the
   same scratch directory. The module itself only reads. Verify compares
   the complete second tree against the captured manifest. It refreshes
   authority before scanning, at every area and before returning counts.
   Cancellation, unsupported kernel features, stale evidence, extra or
   missing entries and any mismatch yield no partial credit.

Every declared Config, Data and explicitly selected Media area requires its
own nonempty file inventory. The layout includes Cache for identity checks,
but cache is excluded from both trees and cannot establish coverage alone.
A successful result reports area counts by role plus files and bytes at
that instant. No paths, digest list or reusable authorization leave the
verifier. There is no time-based validity or durable success indicator.

## Bounds and trust boundary

At most 32 declared areas, 256 total entries including area directories per
tree, depth 8 below each area, 512 relative path bytes including area ID,
8 MiB per file and 32 MiB total per tree. Content is streamed in 32 KiB
chunks. Linux openat2 restricts each component beneath its directory and
rejects symlinks and mount crossings. Only directories and regular files
are accepted. Hard links, repeated inodes and captured source identities
in the restored tree are refused. File metadata is checked around reads.
This assumes local, private, stable test trees with no concurrent writers,
mount changes or descriptor reassignment. It provides no atomic filesystem
snapshot, physical drive separation, metadata/ACL comparison or proof of
database consistency. Context checks cannot interrupt a blocked kernel read.

## Application limits

- Jellyfin configuration and selected media require separate coverage. The
  media input remains read-only. No real library is accessed.
- Syncthing replication, retention and versioning do not establish a backup.
- Paperless requires a complete protected exporter result and an isolated
  same-version import with application checks. Its three logical registry
  roles cannot stand in for the full six-area layout. Do not use this
  comparison to clear its restore gate.

No real exporter, Restic repository, database, application, restore job or
active data directory is involved. No Store readiness claim changes.
