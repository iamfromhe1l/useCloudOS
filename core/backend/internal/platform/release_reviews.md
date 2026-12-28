# Store archive review contract

Only current authenticated administrators can use these routes. Development
identity alone is insufficient. Responses are snapshots, never an admission
decision. Clear them on a session, selection or revision change, refresh or
error. Do not persist form input, send analytics or log request bodies.

Base is `/api/v1/store/releases`. Encode app ID and exact canonical SemVer
as separate path segments, preserving build metadata. No query parameters.

* GET base returns `{"items":[{"app":"example","version":"1.0.0","revision":"0","expires":"2030-01-01T00:00:00Z","status":"recorded"}],"partial":false}`.
  At most 100 entries in app/version order. With partial=true use exact lookup
  for missing entries. GET base/{app}/{version} uses the same envelope with
  zero or one entry. A recorded decision says nothing about publisher trust
  or archive availability. Other statuses are expired and revoked. A revoked
  decision is terminal and omits expires.
* GET base/{app}/{version}/review/{revision} performs an explicit fresh check.
  A match returns package=signature-matched-offline. Otherwise package=unknown,
  including unavailable, stale, untrusted or mismatched evidence. In both cases
  production=blocked, lanDefault=default-off (policy only), and registration,
  start, config, data, cache, readOnlyMedia, credentials, isolation, lan,
  interface, configBackup, libraryBackup, mediaBackup and rollback are unknown.
  Never infer a live service, installation, network or recovery capability.
* POST base/{app}/{version}/approve requires exactly archiveSha256,
  contentSha256, signerKeyId (each 64 lowercase hex digits obtained independently
  of this catalog) and expires. Recording an expectation does not trust a key.
* POST base/{app}/{version}/renew requires revision, expires and until.
  POST base/{app}/{version}/revoke requires revision and expires. Echo the
  displayed revision and deadline exactly. Only a later deadline is accepted
  for renewal. Neither operation can change digests or signer.

All POST fields are JSON strings. Use application/json, a same-origin browser
Origin and at most 4096 bytes. UTC timestamps require Z and optional 1–6
fractional digits. Revisions are decimal strings, never floating-point numbers.
A 204 means the decision was recorded. Read again after any decision.
A 400/415 means invalid input, 401/403 requires renewed authorization,
409 means the decision could not be confirmed, 503 means unavailable.
On timeout or lost response recheck by exact GET, never replay a POST.

The server reads only a single regular file named
`group-review/{app}@{version}.zip` beneath its configured catalog. Linux
openat2 and procfs are required. No directory scans or extraction. Limit
1 MiB, two simultaneous reads per router. A deployment without this capability
reports unknown. The ordinary catalog/install path does not consume this ZIP.
