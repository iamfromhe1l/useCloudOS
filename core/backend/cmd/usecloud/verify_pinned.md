# Check a signed package against independent expectations

Use a trusted local Linux filesystem and the original signed package. Obtain
the five expected values separately from the file being checked. Never fill
them in automatically from its manifest, signature, installer or recipe.

```sh
usecloud app verify-pinned ./example.usecloud --app example --version 1.0.0 \
  --archive-sha256 "$ARCHIVE" --content-sha256 "$CONTENT" --signer-key-id "$KEY_ID"
```

Each option is mandatory exactly once. Match the exact app ID and SemVer
including any build metadata. Use 64 lowercase hexadecimal digits without
a prefix for each of the three SHA-256 values. They cover the original ZIP
bytes, the signed usecloud-content-v1 listing, and the raw Ed25519 public key,
respectively. Paths and arguments may be visible to shell history or local
process inspection. Use ./ for a filename starting with a dash.

The same descriptor reader as review-supply requires openat2 and procfs.
It refuses symbolic links and nonregular files and checks file identity and
metadata around the read. Avoid remotely mounted filesystems. The one-shot
command allows 15 seconds for reading and checking the package.

This narrow profile targets the regular-file Deflate ZIP emitted by pack and
sign. It enforces 128 MiB compressed, 256 MiB expanded, 2048 entries and
512 ASCII bytes per entry name. It rejects ambiguous paths, comments, ZIP64,
nonstandard extra records, noncanonical local framing, unused compressed bytes
and signature JSON differing from the signer's canonical representation.
Other ZIP producers can therefore fail even when ordinary verify succeeds.
Managed group review fixtures remain outside this package format.

Exit 0 gives a fixed JSON result only after the independent pins match and
the existing package verifier validates the manifest, content and Ed25519
signature. The origin of the expectations remains imported_unverified.
There is no publisher enrollment, revocation lookup, trust, admission or
installation decision. No extraction, persistent state or network calls.
Input failure returns 1 with a fixed diagnostic and empty stdout.
