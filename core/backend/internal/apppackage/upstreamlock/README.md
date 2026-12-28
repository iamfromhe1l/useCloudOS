# Offline OCI release evidence

Use from a packaging review test, once per expected service. See
[the historical example](../immich_preview_test.go) and [its source
lock](../testdata/immich-v3.4.2/source.json). No production command imports
this package. From core/backend run:

```sh
GOPROXY=off go test -race ./internal/apppackage/... -run 'Test(OfflineSelection|RehashedEvidence|DocumentBounds|ImmichReleasePreview)$'
```

1. Record independent expectations for the SHA-256 of the reviewed source
   lock, GitHub project URL, 40-hex revision, release, exact Linux platform,
   service key, image tag and repository@sha256 platform pin. Never derive
   all expectations from the same unreviewed input.
2. Pass the unmodified source.json, OCI index and selected manifest bytes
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
