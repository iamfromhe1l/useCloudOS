# Paperless-ngx v3.6.3 · offline Linux amd64 observations

`PaperlessSnapshot()` returns a populated record only alongside
`ErrPaperlessProfile`. This is a stricter HOLD than digest-only. Never use the
result to install, authorize or start services. Missing, swapped or damaged
evidence suppresses the full record.

## Source and dependency selection

[Release 491730050](https://api.github.com/repos/paperless-ngx/paperless-ngx/releases/tags/v3.6.3)
was stable on 2026-12-21 at 19:31:36 UTC. GitHub reported immutable=false.
The [annotated tag](https://api.github.com/repos/paperless-ngx/paperless-ngx/git/tags/96271642e30ab858bf812bdb70228e478c893bf8)
was unsigned and pointed at 53e5bf00b0c128b4b97abf112851c0448d22293c.
The [image workflow](https://github.com/paperless-ngx/paperless-ngx/blob/53e5bf00b0c128b4b97abf112851c0448d22293c/.github/workflows/ci-docker.yml)
uses semantic version tags without the Git v prefix.

The [PostgreSQL Compose file](https://github.com/paperless-ngx/paperless-ngx/blob/53e5bf00b0c128b4b97abf112851c0448d22293c/docker/compose/docker-compose.postgres.yml)
at that commit and tag had identical SHA-256. Only its hash and the chosen
image identities are kept in [source.json](testdata/paperless-3.6.3/source.json).
No Compose content or credentials are embedded. The release JSON is a
normalized GitHub extract. The Compose hash records capture, with no live
source check during replay.

- webserver uses ghcr.io/paperless-ngx/paperless-ngx:3.6.3 instead of the
  floating latest in Compose. No claim that latest still points there.
- broker uses docker.io/valkey/valkey:9.2.2-alpine. Its index matched
  9-alpine byte for byte at capture. [Valkey release](https://github.com/valkey-io/valkey/releases/tag/9.2.2).
- db uses docker.io/library/postgres:18.7. Its index matched 18 at capture.
  The selected manifest reports [18/trixie packaging](https://github.com/docker-library/postgres/tree/5f4fd2610c1a678ef1bc7ec2962e39f32d895387/18/trixie).
  That revision belongs to the packaging repository.

## Evidence boundary

Tags can move. The exact [review pins](paperless_snapshot.go) bind each
repository, index and selected leaf separately. Anonymous metadata GETs used
`https://ghcr.io/v2/` and `https://registry-1.docker.io/v2/` with each
repository path and `/manifests/{tag-or-digest}`. Every .bytes file preserves
the response body. SHA-256 matched Docker-Content-Digest. No blob requests.

The unchanged shared Review returns ErrDependencyOnly for webserver and
broker because their tags differ from v3.6.3. Neither proves source lineage.
The PostgreSQL index includes vendor annotations and unsupported platforms
including arm/v5 and riscv64. Review still rejects it. The separate observation
only checks exact pinned bytes, the unique amd64 descriptor, its size and
packaging annotations. It never rewrites the index or enables another platform.

The web linked manifest identifies the selected leaf and advertises SLSA v1
(66874 bytes, sha256:9982f5308eab5bbea64f91b8413759aa6461009f2d5f692816c7e7f4e9c5cf96).
The db index links an older manifest without a subject field advertising
SPDX and SLSA v0.2. No linked attestation was observed in the broker index.
No statement, signature, config or layer was retrieved separately. Publisher
trust, material completeness and operational compatibility remain unverified.

From core/backend run `GOPROXY=off go test -race ./internal/apppackage/upstreamlock -run TestPaperless`.
