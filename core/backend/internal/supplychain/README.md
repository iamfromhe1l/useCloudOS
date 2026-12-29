# Offline inventory and findings

Call `Normalize(sbom, scan, expected, now)` with a server-selected leaf manifest
digest and platform, independently supplied SHA-256 commitments to the two
original byte streams, and a server clock. Bound each read to MaxBytes plus
one for overflow detection. Do not log or persist uploads, request bodies,
decoder diagnostics or unfiltered scanner configuration
([Grype advisory](https://github.com/advisories/GHSA-6gxw-85q2-q646)).
Only the typed projection or one of four constant errors leaves this package.
The caller owns authentication, lifetime, request limits and rendering as text.

This is an intentionally narrow comparison profile, not full schema validation.

- [Syft 1.58.0 native schema 16.1.13](https://github.com/anchore/syft/blob/0849d9ac0695f61ecbfa508ae7371db90d35ddea/schema/json/schema-16.1.13.json),
  [image metadata](https://github.com/anchore/syft/blob/0849d9ac0695f61ecbfa508ae7371db90d35ddea/syft/source/image_metadata.go)
  and [encoder fixture](https://github.com/anchore/syft/blob/0849d9ac0695f61ecbfa508ae7371db90d35ddea/syft/format/syftjson/testdata/snapshot/TestImageEncoder.golden).
  The schema URL is compared as text only.
- [Grype 0.124.0 presenter](https://github.com/anchore/grype/tree/f28c64817b91de352e6ecc6e90303b644c627b70/grype/presenter/models),
  [image fixture](https://github.com/anchore/grype/blob/f28c64817b91de352e6ecc6e90303b644c627b70/grype/presenter/json/testdata/snapshot/TestJsonImgsPresenter.golden),
  [database status](https://github.com/anchore/grype/blob/f28c64817b91de352e6ecc6e90303b644c627b70/grype/vulnerability/provider.go).
  Fixture builds with omitted schema or placeholder tool versions do not
  qualify. Both checked-in examples here are synthetic.
- Both sources must declare image metadata with the same SHA-256 leaf,
  image ID, OCI or Docker v2 manifest type and linux/amd64 or linux/arm64
  without a variant. A path-only sbom-file, manifest list or tag alone cannot
  select a platform. Neither the Grype image source nor matching artifact IDs
  proves the SBOM was scanned. Binding stays imported_unverified, incomplete
  stays true. Filtered or logically partial inventories may be indistinguishable
  from complete ones. No clean, provenance, trust or installation verdict.
- Exact artifact ID, type, name and version are required. Unsupported display
  tokens (including path-like names), unknown fields outside skipped metadata,
  explicit truncation, ambiguous pairs and invalid dates reject the whole pair.
  Only matching fields are interpreted. Embedded manifests, configs, private
  metadata, ignore rules and URLs are never forwarded. Limits are 8 MiB per
  document, 4096 packages, 4096 total findings, depth 48, 500000 tokens,
  8192 items per array, 2 MiB per string and 256 bytes per field name.
- Count active artifact/namespace/advisory matches separately from ignored
  ones. Unmatched means neither, not confirmed unaffected. Fix state describes
  upstream availability, never patch application. Missing severity and the
  pinned presenter's empty fix state map to unknown. A missing DB date is
  unknown. Invalid provider status, future dates or build after scan reject.
  [Five days](https://github.com/anchore/grype/blob/f28c64817b91de352e6ecc6e90303b644c627b70/cmd/grype/cli/options/database.go)
  is a display age measured from DB build to review, independent of admission.
