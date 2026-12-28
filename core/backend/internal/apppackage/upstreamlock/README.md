# Offline OCI and Docker Schema 2 release evidence

Use from a packaging review test, once per expected service. See
[the historical example](../immich_preview_test.go) and [its source
lock](../testdata/immich-v3.4.2/source.json). The protected Store [candidate reader](../../platform/jellyfin.md)
uses JellyfinSnapshot solely to display the pinned metadata. Installation,
trust and runtime admission do not consume this verifier. From core/backend run:

```sh
GOPROXY=off go test -race ./internal/apppackage/... -run 'Test(OfflineSelection|RehashedEvidence|DocumentBounds|ImmichReleasePreview|JellyfinReleaseMetadata|DockerSchema2)$'
```

1. Record independent expectations for the SHA-256 of the reviewed source
   lock, GitHub project URL, 40-hex revision, release, exact Linux platform,
   service key, image tag and repository@sha256 platform pin. Never derive
   all expectations from the same unreviewed input.
2. Pass the unmodified source.json, index or Docker manifest list and selected manifest bytes
   to `upstreamlock.Review(expected, lock, index, leaf)`. The lock is the
   existing local release record, not a GitHub API response. Check the
   complete service set and release assets separately.
3. Every error means HOLD. In particular, `ErrDependencyOnly` distinguishes
   an independently tagged dependency with matching descriptors but no
   upstream source proof. The historical PostgreSQL and Valkey entries
   must reach exactly this result. The server and ML indexes carry matching
   source, version and revision annotations.

A nil error establishes internal consistency only. The lock binds a repository
and tag to an index digest. Raw registry responses alone cannot establish
where they came from or what a mutable tag resolves to today. Annotations
are assertions. No signature, publisher, attestation payload, config bytes,
layer content, runtime architecture, grants or installation are verified.
Synthetic examples use registry.invalid and convey no upstream pins.

## Closed evidence profile

- At most 256 KiB and eight nesting levels per document. Strict Go JSON v2
  rejects duplicate or unknown fields, invalid Unicode and trailing values.
  Nulls are rejected. Supply 1–32 assets and 1–32 images in the lock.
- OCI schema 2 index with at most 64 descriptors. Linux amd64, arm64,
  arm64/v8, arm/v7 and ppc64le only. An omitted variant never matches v8.
  Platform duplicates and repeated descriptor digests fail. Only linked
  Docker attestation descriptors may have unknown/unknown and cannot win
  selection.
- The selected descriptor binds exact byte size and SHA-256 to a schema 2
  OCI image manifest with an OCI config and 1–256 gzip layer descriptors.
  Unsupported types, extensions and annotations fail closed. Repository
  attribution comes from the expected pin and lock, with any explicit
  repository annotation checked for agreement. No tag or URL is fetched.

## Jellyfin 12.4 · digest match, provenance HOLD

[Official container documentation](https://jellyfin.org/docs/general/installation/container/)
identifies ghcr.io/jellyfin/jellyfin. [Server release v12.4](https://github.com/jellyfin/jellyfin/releases/tag/v12.4)
points to [83d0d0e7](https://github.com/jellyfin/jellyfin/commit/83d0d0e7f76e23e2e085c8ff67d28b772d35967d).
The upstream image tag is 12.4. No useCloudOS package version is assigned.
In [the fixture](testdata/jellyfin-12.4/source.json), release.json is a
six-field extract from [GitHub](https://api.github.com/repos/jellyfin/jellyfin/releases/tags/v12.4).
The two .bytes files preserve exact GHCR response bodies from
`https://ghcr.io/v2/jellyfin/jellyfin/manifests/` with these references.
Their SHA-256 values matched Docker-Content-Digest at capture.

- 12.4 · 743 bytes · sha256:fea863d0cd9ec445985d9c75fc6ed64e38a1d2766cf0c250a33d553f4fc1b771
- linux/amd64 by digest · 2283 bytes · sha256:7da5184caa38c553f219f6772476540081f392a68049e2b68c923f6daf877f8e

Docker lists use the same bounds and exact platform rules. Only Docker
Schema 2 image descriptors, config and gzip layers are accepted together.
Annotations, attestations and mixed media families fail closed in this profile.
A complete match always returns **ErrDigestOnly**. Neither document binds
the server revision to this build. The [packaging Dockerfile](https://github.com/jellyfin/jellyfin-packaging/blob/12a5fb713de032ee311b5ec9c2639293aa329665/docker/Dockerfile)
cannot prove the published build. Config labels and layers were not fetched.
No signature, trusted publisher, deployment or installation follows from this check.
