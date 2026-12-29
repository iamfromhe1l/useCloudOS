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

The source must supply independently bound composition and scan subjects,
the exact SBOM byte digest, and a matching SBOM digest independently observed
for that scan. Never derive the latter by copying the former. Missing or
unequal linkage hides counts. A match alone does not establish provenance.
A matched link can remain visible when dates or totals are unusable.
The source supplies the freshness deadline for both the report and its
database. Without it or either valid observation date, status is unknown
and report is omitted. At or beyond the deadline, label counts historical.
Show incomplete coverage independently of age. Each histogram sums to the
match count. Counts are bounded at 100000 each. Matches are neither distinct
CVEs nor affected-package counts. Zero matches cannot establish safety.

Clear evidence on session, selection or release changes, errors and refresh.
Responses use no-store. Authorization failure gives 401/403, unsupported
method 405, invalid input 400, unavailable candidate 404 and changed selection
during review 409. A withdrawn observation returns unknown without counts.
The final session and immutable release checks are point-in-time observations.

Only a test fixture keeps an immutable normalized snapshot in memory.
There is no production import, scanner, raw JSON storage, persistence,
background refresh, network retrieval or change to installation policy.
