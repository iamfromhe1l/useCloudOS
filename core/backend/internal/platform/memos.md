# Memos candidate

An administrator can explicitly request `GET /api/v1/store/candidates/memos`
without parameters or a body. The response describes embedded metadata only.
Discard it on sign-out, selection change, refresh or failure. The linked SLSA
statement has not been read. No publisher, package or approval is implied.

```json
{
  "metadata": {
    "release": "26.11.3",
    "source": "https://github.com/usememos/memos",
    "revision": "09a874553a767d0b627c430b896809cf4cf8c3e6",
    "publishedAt": "2026-11-28T05:54:50Z",
    "platform": "linux/amd64",
    "license": "MIT",
    "repository": "ghcr.io/usememos/memos",
    "tag": "26.11.3",
    "indexDigest": "sha256:544d36b5f2a0747addb16e320bd601fddf626e29d71ddcbd371c3443c2636274",
    "manifestDigest": "sha256:5466b9cc0b652b7f93bba3a3e5f4d77fd8552420c6e98ea07508a04d4bcef86a",
    "linkedDigest": "sha256:acf3927b2fd8f03cb366f3ad76ae4dffd935da899870b3a3fad2942157788d48",
    "descriptor": "slsa-v1-linked"
  },
  "digest": "metadata-match-only",
  "statement": "unread",
  "provenance": "unproven",
  "signature": "not-verified",
  "package": null,
  "publisher": null,
  "approval": "none",
  "installation": "blocked",
  "proposed": {
    "services": 1,
    "dataTarget": "/var/opt/memos",
    "database": "sqlite",
    "port": 5230,
    "lan": "default-off",
    "login": "upstream-own",
    "sharedMount": false,
    "familyMount": false,
    "egress": "default-off"
  },
  "placement": "unsupported-target",
  "startup": "unverified-capability",
  "network": "unknown",
  "runtime": "unknown",
  "backup": "unknown",
  "recoveryTrial": "not-performed"
}
```

The proposal is informational. The managed data target allowlist excludes
`/var/opt/memos`. Upstream startup uses root ownership changes and su-exec
to switch to UID/GID 10001. Compatibility with the restricted runtime remains
unverified. No mount, capability, connection, login or backup is provisioned.
