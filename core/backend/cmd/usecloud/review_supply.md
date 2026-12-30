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

## Compare two observations of one image

Use the same candidate selector and supply each pair's four review options
exactly once within its own block. Obtain **all four** expected byte hashes
independently. Equal files may legitimately have equal commitments.

```sh
usecloud app compare-supply syncthing main \
  --before --sbom ./a.syft.json --scan ./a.grype.json \
    --expected-sbom "$SBOM_A" --expected-scan "$SCAN_A" \
  --after --sbom ./b.syft.json --scan ./b.grype.json \
    --expected-sbom "$SBOM_B" --expected-scan "$SCAN_B"
```

The Linux reader, local storage precautions and supported pairs above apply.
The comparison has a 15-second read and processing deadline. Each document
is limited to 8 MiB. Each pair is limited to 4096 packages and 4096 findings
including ignored ones. Both pairs must pass the same import profile against
one pinned platform and leaf digest, with identical image ID and manifest
media type. Comparison additionally requires a database build time on each
side and a namespace on every advisory. On input failure or timeout, discard
both sides and emit only a fixed diagnostic on stderr.

The single JSON object contains two review summaries (`before`, `after`)
and aggregate `changes`. Direction follows argument order. `databaseBuildOrder`
is the second build time relative to the first (`earlier`, `equal`, `later`),
compared as UTC instants. An older database is allowed and visible. Equal
timestamps cannot establish equal database contents. Both freshness labels
use one review clock. The same inputs give the same output at a fixed clock.

- Package counts use exact case-sensitive artifact IDs. Reusing an ID with
  different type, name or version rejects the comparison. A different ID
  counts separately even if display labels agree.
- `added`, `missing`, `changed` and `unchanged` count observations keyed by
  artifact ID, namespace and advisory ID across active and ignored findings.
  The first total equals missing + changed + unchanged. The second equals
  added + changed + unchanged.
- A retained observation counts once as changed if normalized severity,
  fix state or ignored status differs. `severityTransitions` and
  `fixTransitions` use enum pairs such as `high->low`. `newlyIgnored` and
  `newlyActive` count switches among retained observations. These breakdowns
  overlap. Fix version lists and raw labels are never displayed or diffed.
  The two review summaries still histogram active findings only.

A missing observation does not establish remediation. Inventory coverage,
ignore rules and database contents can change independently of the image.
Neither a change in counts nor a newer database proves a change in risk.
