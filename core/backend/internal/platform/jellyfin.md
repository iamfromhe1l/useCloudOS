# Store · Jellyfin evidence

GET `/api/v1/store/candidates/jellyfin` takes no parameters or body. Use the
existing same-origin admin session. Only a complete 200 response is evidence.
Clear the previous display on refresh, error or session change. Do not cache
it or turn these fields into an install or launch action.

| Field                                                          | Meaning                                                                                                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| snapshotRevision, committedAt                                  | Core commit 6ec0152edcc4abab40d8bd8997f9e7797fe01d29 and its UTC commit time 2026-12-28T13:32:57Z. Capture time and current registry state are unknown. |
| metadata.release, publishedAt, source, revision                | Nested upstream fields for v12.4, its publication time, repository URL and server commit.                                                               |
| metadata.repository, tag, platform                             | Nested image fields for ghcr.io/jellyfin/jellyfin, 12.4 and linux/amd64.                                                                                |
| metadata.indexDigest, manifestDigest, lockDigest, recordDigest | SHA-256 strings prefixed with sha256: for the index, selected manifest, source lock and release extract, respectively.                                  |
| digest, provenance                                             | metadata-match-only, unproven. Docker descriptors cannot bind this image to the server commit.                                                          |
| package, approval, installation                                | JSON null, none, blocked. The candidate supplies no package identity, version, signing or approval evidence. No registry lookup.                        |
| placement, runtime, backup, network                            | Each is unknown.                                                                                                                                        |
| proposed                                                       | {"/config":"retained","/cache":"separate","/media":"read-only","lan":"default-off"}                                                                     |

Proposals describe container targets only. The [service policy](../appmanager/groupreview/jellyfin.go)
requires a declaration, instance generation and independently authorized areas.
None are selected here. Never pass placeholder inputs to PlanJellyfin.

The official image evidence comes from the four [reviewed documents](../apppackage/upstreamlock/README.md)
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

## Optional build review

Use the same GET and send exactly one
`Accept: application/json; profile="jellyfin-build-v1"` header.
The response remains application/json. The existing strict JSON object
gains exactly one key, `projectBuild`, only for that request. Ordinary
application/json retains the previous closed shape. A prior server may
return the original object. Treat absent or malformed project evidence as
unknown. Compare the extended shape exactly, including array length and
order. Keep the old validator strict for the original shape.

The server derives this object from [the Go constructor](../apppackage/upstreamlock/jellyfin_build.go)
and checks the incomplete declaration hash from #235. This hash identifies
the reviewed gaps and cannot serve as the missing independent lock.
The official image digest and snapshot timestamp apply only to that image.

```json
{
  "candidate": "jellyfin-project-12.4-amd64-v1",
  "platform": "linux/amd64",
  "server": "83d0d0e7f76e23e2e085c8ff67d28b772d35967d",
  "web": "0a580ce8df89282dfd120b6d5efb8e106da23bd5",
  "packaging": "12a5fb713de032ee311b5ec9c2639293aa329665",
  "dockerfile": "sha256:b56d241c6380884b66132e05e7b0931060312c42088614caee01bc1cc8ed0c25",
  "status": "HOLD",
  "blockers": [
    "WebBase",
    "ServerBase",
    "RuntimeBase",
    "Node",
    "NPM",
    "Dotnet",
    "FFmpeg",
    "Recipe",
    "Toolchain",
    "NPMLock",
    "NPMClosure",
    "NuGetClosure",
    "APTSnapshot",
    "APTClosure",
    "AdditionalDownloads",
    "independentLock"
  ],
  "publisher": null,
  "outputDigest": null,
  "package": null,
  "provenance": "unproven",
  "installation": "blocked"
}
```
