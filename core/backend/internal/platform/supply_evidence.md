# Store candidate image evidence v1

Use an explicit authenticated administrator GET to
`/api/v1/store/candidates/{app}/evidence/{service}`. Only these pairs resolve.

| app | service | subject in the existing candidate metadata |
| --- | --- | --- |
| jellyfin | main | manifestDigest |
| syncthing | main | manifestDigest |
| paperless | webserver | webserver.manifestDigest |
| paperless | db | db.manifestDigest (PostgreSQL) |
| paperless | broker | broker.manifestDigest (Valkey) |

No query, body, report, path, digest override or credential is accepted.
The server checks the embedded upstream record twice. Match every subject
field to the displayed candidate. Version is the exact upstream release label,
including v. Revision is the complete upstream commit. Platform binds OS and
architecture. A matching leaf does not authenticate a publisher, establish
what is installed, resolve Paperless's index limitation or authorize any action.
ZIP pin decisions have no authority over this endpoint.

Default response for Syncthing with no source configured

```json
{"origin":"unproven","sbomLink":"unknown","app":"syncthing","service":"main","version":"v2.2.0","revision":"4c7658921531133bfcb7f73679bf4263555d5332","manifestDigest":"sha256:a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5","platform":"linux/amd64","status":"unknown"}
```

A synthetic linked response uses the same subject and origin, with
`sbomLink` equal to `matched`, `status` equal to `available` or `stale`, and
a report of the following shape (illustrative counts only).

```json
{"observedAt":"2026-12-28T10:00:00Z","databaseBuiltAt":"2026-12-28T01:00:00Z","incomplete":true,"packageCount":31,"matchCount":2,"severity":{"critical":0,"high":1,"medium":0,"low":0,"negligible":0,"unknown":1},"fix":{"fixed":1,"notFixed":0,"wontFix":0,"unknown":1}}
```

The parser checks separate commitments to the exact Syft and Grype bytes.
Both image sources must identify the selected platform manifest. The parser
reports `imported_unverified`. It cannot tell which SBOM a scan consumed.
A separate observation must bind the exact candidate, the scan digest, the
consumed SBOM digest and the observation time. Only tests simulate this
receipt. Never derive it by copying the expected hash, matching packages or
reading a scan timestamp. Without it, omit the report and return unknown.
Even a matched link leaves origin unproven.

A receipt must not predate the scan or be in the future at response time.
Known times must satisfy `database build <= scan <= observation <= review`.
When scan time is absent, compare database build directly with observation.
Inconsistent ordering suppresses the link and all counts. Scan time remains
internal and cannot substitute for independently observed time.
A matched link can remain visible when the database date is missing. Hide
counts in that case or when dates or totals are invalid. Use the database
build time for age at response. Exactly 120 hours is still available. Older
results are stale. The observation time is independent of the database date.
Coverage is always incomplete. Each histogram sums to active matches only.
Ignored matches are excluded from all three totals, including ignored-only
reports. Zero active matches cannot establish safety. Upstream fix availability
does not say a patch was applied. The parser caps packages and total findings
(active plus ignored) at 4096 each. Counts are neither unique CVEs nor
affected-package counts.

Clear evidence on session, selection or release changes, errors and refresh.
Responses use no-store. Authorization failure gives 401/403, unsupported
method 405, invalid input 400, unavailable candidate 404 and changed selection
during review 409. A withdrawn observation returns unknown without counts.
The final session and immutable release checks are point-in-time observations.

Only a test fixture keeps an immutable normalized snapshot in memory.
There is no production import, scanner, raw JSON storage, persistence,
background refresh, network retrieval or change to installation policy.

## Synthetic browser harness

Linux tests built with `-tags storebrowser` may call
`h.WithSupplyBrowserFixture(app, service, scenario).Bind(...)` before login.
This returns a copy configured for one candidate and one service only.
The available and stale fixtures have 31 packages and two active matches,
zero has no active matches, unknown has a missing database date and unlinked
has no independent pairing. Other scenarios disable the source. No scenario
can be selected by an HTTP request. Normal builds exclude this constructor.
