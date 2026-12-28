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
This is a descriptor only. No blobs, separate configs or layers were requested.
GHCR referrers and GitHub repository attestations returned HTTP 404 for both
index and leaf. This does not exclude embedded links or other publications.

A future authorized review must independently check the statement bytes,
subject, source revision, builder and authenticated signature or equivalent
trusted evidence. A digest and a predicate label alone cannot establish lineage.

From core/backend run `GOPROXY=off go test -race ./internal/apppackage/upstreamlock -run TestSyncthing`.
