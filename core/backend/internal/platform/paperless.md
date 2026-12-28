# Paperless-ngx · local Store evidence

GET /api/v1/store/candidates/paperless with the current admin session.
No parameters or request body. Require HTTP 200 and this exact closed object.
Clear evidence on refresh, error, denial, or session change.

```json
{
  "metadata": {
    "release": "v3.6.3",
    "source": "https://github.com/paperless-ngx/paperless-ngx",
    "revision": "53e5bf00b0c128b4b97abf112851c0448d22293c",
    "publishedAt": "2026-12-21T19:31:36Z",
    "platform": "linux/amd64",
    "webserver": {
      "repository": "ghcr.io/paperless-ngx/paperless-ngx",
      "tag": "3.6.3",
      "indexDigest": "sha256:51992fd0d2b070a52c55b389025ee13d80991f05828f3c07b360e15d6a58b517",
      "manifestDigest": "sha256:b89a80ab0557f69a9cb8c99d2cc410654761cc7c39015fad16f1a2546fe0e801",
      "linkedDigest": "sha256:cf53f3f3d5ee8e730c2f1f140dd3884233a0113543763052ab0d764e122fa389",
      "descriptor": "slsa-v1-linked"
    },
    "db": {
      "repository": "docker.io/library/postgres",
      "tag": "18.7",
      "indexDigest": "sha256:6ffe8a1f493d046f17c6ba72238347d9b9c63bf90d1dd385ecee394942eaf8bc",
      "manifestDigest": "sha256:07315615d76e42127d2030b527f049d8a0af49e64f2b6fe6fcde26f9ce4bf786",
      "linkedDigest": "sha256:5b7bea664d6bf23fa76a54b63ba6ecb34dd8de1ae9da964346f2c9883dae29b2",
      "descriptor": "legacy-index-link-only"
    },
    "broker": {
      "repository": "docker.io/valkey/valkey",
      "tag": "9.2.2-alpine",
      "indexDigest": "sha256:63acba13b60aa26caba528dd1db935fc635607daf043cd49f76162187059784c",
      "manifestDigest": "sha256:15a8c5f03d7c1398ea55cc3863900137d7ce9e96ddd97cf519fd8256fdb73135",
      "linkedDigest": null,
      "descriptor": "none-observed"
    }
  },
  "digest": "metadata-match-only",
  "postgresIndex": "unsupported",
  "statement": "unread",
  "provenance": "unproven",
  "signature": "not-verified",
  "package": null,
  "publisher": null,
  "approval": "none",
  "installation": "blocked",
  "proposed": {
    "webData": "private-state-index",
    "webMedia": "private-originals-archives",
    "database": "private-durable",
    "broker": "private-separate",
    "lan": "default-off",
    "consume": "isolated-disposable-copies-only",
    "export": "isolated-restricted-staging",
    "filesMount": false,
    "familyMount": false,
    "syncthingMount": false,
    "recovery": "complete-export-same-version-restore-required"
  },
  "ocrLanguagePack": "unknown",
  "russianOCR": "unverified",
  "intake": "unknown",
  "layout": "blocked",
  "credentials": "blocked",
  "gui": "blocked",
  "network": "unknown",
  "runtime": "unknown",
  "backup": "unknown",
  "recoveryTrial": "not-performed"
}
```

The [pinned snapshot](../apppackage/upstreamlock/paperless.md) must return
ErrPaperlessProfile. Its PostgreSQL index is unsupported. The web descriptor
links an unread statement. The older DB link is index-only. No broker link
was observed in the captured index. External signatures remain unknown.
The metadata comparison digest binds only the ordered compact metadata JSON
for this projection. It cannot confer trust or authorize installation.

Proposals describe separate private stores and isolated temporary intake
and export areas. Processed copies can be deleted. Never attach originals,
Shared, Family or Syncthing to consume. No area has been selected.
Blocked means that this candidate cannot authorize the operation. Existing
system settings are unknown. Documented OCR defaults cannot
establish installed language packs or working Russian OCR. This review
performs no intake, complete export or same-version restore. It cannot
determine whether a backup exists.
