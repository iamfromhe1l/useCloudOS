# Duplicate insights — isolated Files review

Public route **HOLD**. Proposed GET /api/apps/files/duplicate-insights?path=Photos&hidden=0.
Only the private synthetic handler accepts /duplicate-insights. No manifest
entry or live handler. Pass a nonempty Shared-relative folder, optional
hidden=0 or 1 (default 0), no additional parameters or body. No Family roots.

    {"path":"Photos","hidden":false,"complete":true,"totals":{"files":2,"duplicateBytes":12,"groups":[{"size":12,"paths":["Photos/a","Photos/b"]}]}}
    {"path":"Photos","hidden":false,"complete":false,"reason":"limit"}

Files counts all included regular entries. Groups contain Shared-relative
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
including synthetic authorization. HTTP 400 invalid, 403 denied, 408 cancelled,
429 busy, 504 deadline. No totals on any failure. Discard on navigation,
account change, failed refresh or loss of access.

The internal grouping seam accepts same-size candidates (path, size, digest)
and returns index groups. Only a fixture is wired in tests. Integrate the
reviewed pure grouper before enabling. The authorization callback is a
request-scoped test seam, never a substitute for Core enforcement.

Core must first enforce manifest storage.shared.read for the original user
or administrator and rewrite only that precise request to a distinct private
route unreachable through legacy Core. Buffer and check the complete response
before release. Recheck the same live principal, role, subject, generation,
expiry, publisher trust, Files installation, digest, revision, running state,
manifest route and read grant before and after. Missing verification must
deny. CurrentAdminSessionDeadline and BackupComparisonSnapshot are restricted
to administrator and Backup respectively. The ordinary proxy checks only
before forwarding and cannot safely expose this feature.
