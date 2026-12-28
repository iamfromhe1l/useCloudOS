# Store · Jellyfin evidence

GET `/api/v1/store/candidates/jellyfin` takes no parameters or body. Use the
existing same-origin admin session. Only a complete 200 response is evidence.
Clear the previous display on refresh, error or session change. Do not cache
it or turn these fields into an install or launch action.

| Field | Meaning |
| --- | --- |
| snapshotRevision, committedAt | Core commit 6ec0152edcc4abab40d8bd8997f9e7797fe01d29 and its UTC commit time 2026-12-28T13:32:57Z. Capture time and current registry state are unknown. |
| metadata.release, publishedAt, source, revision | Nested upstream fields for v12.4, its publication time, repository URL and server commit. |
| metadata.repository, tag, platform | Nested image fields for ghcr.io/jellyfin/jellyfin, 12.4 and linux/amd64. |
| metadata.indexDigest, manifestDigest, lockDigest, recordDigest | SHA-256 strings prefixed with sha256: for the index, selected manifest, source lock and release extract, respectively. |
| digest, provenance | metadata-match-only, unproven. Docker descriptors cannot bind this image to the server commit. |
| package, approval, installation | JSON null, none, blocked. The candidate supplies no package identity, version, signing or approval evidence. No registry lookup. |
| placement, runtime, backup, network | Each is unknown. |
| proposed | {"/config":"retained","/cache":"separate","/media":"read-only","lan":"default-off"} |

Proposals describe container targets only. The [service policy](../appmanager/groupreview/jellyfin.go)
requires a declaration, instance generation and independently authorized areas.
None are selected here. Never pass placeholder inputs to PlanJellyfin.

The sole source is the four [reviewed documents](../apppackage/upstreamlock/README.md)
embedded from #229. Each must match its independent byte hash. Only the exact
ErrDigestOnly result qualifies for this limited display. There is no fetch,
archive, layer, credential or admission path. Auth.Protect retains its usual
session activity bookkeeping. The reader checks the same live generation
and both deadlines around verification and performs no domain writes.

Missing session returns 401, denied or changed authorization 403, invalid
input 400, unsupported method 405, unavailable evidence 503. Treat every
non-200 as unconfirmed. Do not depend on error bodies from middleware.

With USECLOUD_TEST_DATABASE_URL pointing to a disposable local PostgreSQL,
run from core/backend:

    go test -race -count=1 -v ./internal/platform ./internal/apppackage/upstreamlock -run TestJellyfin

Check that TestJellyfinCandidateHTTP executed. It skips without a test database.
