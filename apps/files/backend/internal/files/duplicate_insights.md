# Duplicate insights — isolated Files review

Public activation **HOLD** pending the Core gate. Manifest declares GET /api/apps/files/duplicate-insights?path=Photos&hidden=0.
The Files service handles only GET /_internal/duplicate-insights over its
private socket. This path is absent from the manifest. A legacy Core sends
the public path unchanged and receives 404. The dedicated Core gate must
supply exactly one X-Usecloud-User and X-Usecloud-Permissions: storage.shared.read
with no Family identity. Never forward client values. Pass a nonempty Shared-relative folder, optional
hidden=0 or 1 (default 0), no additional parameters or body. No Family roots.

    {"path":"Photos","hidden":false,"complete":true,"totals":{"files":2,"duplicateBytes":12,"groups":[{"size":12,"paths":["Photos/a","Photos/b"]}]}}
    {"path":"Photos","hidden":false,"complete":false,"reason":"limit"}

Files counts all included regular entries, including zero-length files.
Empty files are excluded from grouping. Groups contain Shared-relative
paths, size per file and at least two members. Empty complete groups use [].
Duplicate bytes sum (member count minus one) times size for each group.
This is logical repetition observed using size and SHA-256, never physical
savings or an atomic snapshot. Reads can affect access times. No digest
storage, file writes, background processing or automatic retries.

An incomplete result has only path, hidden, complete and reason (limit,
changed, unsupported or unavailable). Hard links, special files and symlinks
prevent a complete result. Skip .upload-* and apply ordinary hidden filtering.
Limits: 10000 visited entries, 1000 files, depth 32, 2 MiB descendant path
bytes, 128 MiB total candidate reads, 50 groups, 256 KiB serialized JSON.
One shared folder usage slot until actual worker completion. Ten seconds
for the Files handler. HTTP 400 invalid, 403 denied, 408 cancelled,
429 busy, 504 deadline. No totals on any failure. Discard on navigation,
account change, failed refresh or loss of access.

Plan selects complete same-size buckets. Each pinned read is limited to
its reserved length. Compare consumes only complete, stable observations.
Discard partial groups when any budget is exceeded. No digests cross the socket.

Core must first enforce manifest storage.shared.read for the original user
or administrator and rewrite only that precise request to a distinct private
route unreachable through legacy Core. Buffer and check the complete response
before release. Recheck the same live principal, role, subject, generation,
expiry, publisher trust, Files installation, digest, revision, running state,
manifest route and read grant before and after. Missing verification must
deny. CurrentAdminSessionDeadline and BackupComparisonSnapshot are restricted
to administrator and Backup respectively. The ordinary proxy checks only
before forwarding and cannot safely expose this feature.
