# Syncthing v2.2.0 · offline metadata only

Call `SyncthingSnapshot()` for display evidence. Only the exact
`ErrDigestOnly` sentinel accompanies a populated record. Every outcome is
HOLD. Do not infer permission to install, connect peers or share folders.

## Release and source

The [immutable release](https://api.github.com/repos/syncthing/syncthing/releases/tags/v2.2.0)
was published on 2026-12-08 at 10:17:33 UTC. Its [notes](https://github.com/syncthing/syncthing/releases/tag/v2.2.0)
describe a folder separation fix and name ghcr.io/syncthing/syncthing:2.2.0.
The [annotated tag](https://api.github.com/repos/syncthing/syncthing/git/tags/c9fb196899cbc7959ae985b71985b28cb1e1900e)
is reported unsigned. GitHub reports a valid signature on the
[commit](https://api.github.com/repos/syncthing/syncthing/commits/4c7658921531133bfcb7f73679bf4263555d5332).
Neither that signature nor the listed binary checksum asset authenticates
the OCI build. No checksum file, key or binary was fetched.

[release.json](testdata/syncthing-2.2.0/release.json) is a normalized release
extract with the exact GHCR reference from the notes and asset name and digest
from GitHub. [source.json](testdata/syncthing-2.2.0/source.json) is a local
review record. Preserve both tag spellings. The shared Review returns
ErrDependencyOnly for the distinct OCI tag. The snapshot additionally checks
the pinned release and linked metadata before reporting digest-only HOLD.

## GHCR chain

Anonymous metadata GETs under `https://ghcr.io/v2/syncthing/syncthing/manifests/`.
Each .bytes file preserves the response body. SHA-256 matched Docker-Content-Digest.

- 2.2.0 index, 2385 bytes, sha256:49a99e4b6c1304ecd7b726a0fc04c6481a51aa47b5b1cecfb7b595f2ef4f9078
- linux/amd64 leaf, 1241 bytes, sha256:a250857548bf876094264846dc34fb3edfdb41421d84325596d16a138a21e4f5
- Linked attestation manifest, 838 bytes, sha256:11c88f9c11ea2dff08b8e58980611a6c3c836d164972effeaf7be1a176a7bddf

The third response contains an inline empty config placeholder and identifies
the exact leaf as subject. It advertises one in-toto statement with SLSA v1
predicate, 22237 bytes, sha256:76badc1695c6073ed0571ea254a853bb0106990cfc164a87fee3c20727c4637e.
The original snapshot checks only this descriptor. The subsequent offline
review below covers the one referenced statement.
GHCR referrers and GitHub repository attestations returned HTTP 404 for both
index and leaf. This does not exclude embedded links or other publications.

## Separate statement review

The only blob read was the public statement at
`https://ghcr.io/v2/syncthing/syncthing/blobs/sha256:76badc1695c6073ed0571ea254a853bb0106990cfc164a87fee3c20727c4637e`.
Its exact length and hash matched the linked descriptor. The original includes
GitHub event, actor and runner details. Only a [public field extract](testdata/syncthing-2.2.0/statement-review.json)
is committed. It preserves all subjects, external parameters, material digests,
the builder and completeness claims. Only selected internal parameters and
run metadata remain. The extract is not a substitute for the original.

Pass the original bytes to `ReviewSyncthingStatement(raw)` offline. It first
requires the exact descriptor chain and independently pinned size and hash.
Then it compares the projection against the pinned extract. Duplicate keys
and nesting beyond 16 levels are rejected. This profile permits the nested
GitHub payload without changing OCI decoding. The existing Store handler
continues to read descriptors only.

- The in-toto v1 statement names four tags including 2.2.0, all on the
  selected linux/amd64 leaf. BuildKit root request args explicitly include
  vcs:source and vcs:revision matching the upstream repository and commit.
  Image labels alone would not establish either field.
- The claimed builder matches [run 48036166731, attempt 1](https://github.com/syncthing/syncthing/actions/runs/48036166731/attempts/1).
  The two recorded dependencies are Alpine and Go. BuildKit explicitly
  reports incomplete resolved dependencies. The [workflow](https://github.com/syncthing/syncthing/blob/4c7658921531133bfcb7f73679bf4263555d5332/.github/workflows/build-syncthing.yaml#L1055-L1145)
  prepares binaries outside the Docker build. No complete material chain
  or reproducibility is established.
- Publisher signature remains **not verified**. The [release GHCR job](https://github.com/syncthing/syncthing/actions/runs/48036166731/job/147373725764)
  used workflow_dispatch and skipped push-only Cosign signing. This does
  not rule out other signatures. No signature, key or image was retrieved.

An exact match returns partial metadata and ErrDigestOnly. A mismatch or
missing input returns zero evidence and an error. Neither result enables
installation. Offline tests exercise the public projection and negative raw
gate. A positive raw replay requires a separately supplied original.

From core/backend run `GOPROXY=off go test -race ./internal/apppackage/upstreamlock -run TestSyncthing`.
