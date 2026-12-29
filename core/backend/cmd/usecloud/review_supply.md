# Review candidate reports offline

Run the Linux package tool on two explicitly selected regular files on local
storage. Obtain the expected SHA-256 values independently of the documents.
Each value includes the prefix `sha256:` and 64 lowercase hex digits covering
the exact input bytes, including whitespace.

```sh
usecloud app review-supply syncthing main \
  --sbom ./syft.json --scan ./grype.json \
  --expected-sbom "$EXPECTED_SBOM" --expected-scan "$EXPECTED_SCAN"
```

Use each option exactly once. The built-in candidate determines the release,
commit, platform and leaf manifest. The other selectors are `jellyfin main`
and `paperless` with one of `webserver`, `db` or `broker`. Review each service
separately. A report for one image cannot cover the whole application.

Use files up to 8 MiB each. Linux openat2 and procfs are required. All
symlinks in supplied paths are rejected. Use ./ for names starting with a dash.
Use trusted local storage only. A mounted remote filesystem can look like a
regular file and may block. The command makes no network requests, runs no
scanner and stores no report. As with other CLI arguments, local paths may be
visible to shell history and process inspection.

Exit zero means the two documents passed the bounded
[import profile](../../internal/supplychain/README.md) for this candidate.
The single JSON summary is local to this invocation. Severity and fix buckets
count active package/advisory pairs. Ignored pairs are separate. Unmatched
packages have neither kind of pair. Database freshness uses the local clock,
becomes stale after five days and is unknown without a build date.

Origin remains unproven, runtime unknown and coverage incomplete. An image
reference cannot establish that Grype consumed this SBOM. Zero matches provide
no safety guarantee. No Store decision, trust setting or installation changes.
Rejected inputs produce a fixed diagnostic on stderr without a JSON summary.
