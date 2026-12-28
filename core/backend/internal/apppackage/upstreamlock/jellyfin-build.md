# Jellyfin 12.4 project build · offline review only

`jellyfin-project-12.4-amd64-v1` identifies a proposed linux/amd64 build of
the original server and web client. It has no package version or publisher.
The official GHCR snapshot remains a separate Docker artifact on
`ErrDigestOnly`. The current [service candidate](../../../../../docs/architecture/jellyfin-service-candidate.md)
requires that official repository. Never substitute a project pin there.

## Known inputs

The public GitHub commit API resolved
[server v12.4](https://github.com/jellyfin/jellyfin/commit/83d0d0e7f76e23e2e085c8ff67d28b772d35967d),
[web v12.4](https://github.com/jellyfin/jellyfin-web/commit/0a580ce8df89282dfd120b6d5efb8e106da23bd5)
and [packaging v12.4-202610261649](https://github.com/jellyfin/jellyfin-packaging/commit/12a5fb713de032ee311b5ec9c2639293aa329665).
SHA-256 of the [Dockerfile](https://github.com/jellyfin/jellyfin-packaging/blob/12a5fb713de032ee311b5ec9c2639293aa329665/docker/Dockerfile)
bytes decoded from the GitHub contents response is
`b56d241c6380884b66132e05e7b0931060312c42088614caee01bc1cc8ed0c25`.
[build.yaml](https://github.com/jellyfin/jellyfin-packaging/blob/12a5fb713de032ee311b5ec9c2639293aa329665/build.yaml)
selects amd64 and x64. The [builder](https://github.com/jellyfin/jellyfin-packaging/blob/12a5fb713de032ee311b5ec9c2639293aa329665/build.py#L483)
disables BuildKit provenance. No published image lineage follows from these inputs.

## Handoff to dry-run planning

1. Start with `JellyfinBuildSources()`. All remaining fields are unresolved
   and the real candidate must return `ErrBuildInputs`. Use the exact exported
   Go field names in JSON. No implicit resolution or network requests.
2. Require platform manifest pins for Node Alpine, server Debian slim and
   amd64 Debian slim, including the registry names in the validator.
   Record exact Node, npm, .NET SDK and jellyfin-ffmpeg8 versions and
   artifact digests. Tool versions use three numeric components plus an
   optional revision suffix. Keep Debian package epochs in the APT inventory.
3. Commit SHA-256 of each independently reviewed inventory as a separate
   field. Recipe covers the actual build definition, args and patches.
   Toolchain covers builder/frontend, installer and build tools. NPMLock
   covers package-lock bytes. NPMClosure and NuGetClosure cover all resolved
   packages including transitive and platform assets. APTSnapshot identifies
   repository metadata and trust roots. APTClosure covers all stages and
   exact deb versions and hashes. AdditionalDownloads covers external
   drivers and every other fetched input. Inventory review must reject
   missing or repeated records and mutable references. This comparator
   checks commitments only and cannot inspect inventory contents.
4. Call `CheckJellyfinBuildInputs(independentSHA256, rawJSON)` before
   planning. Preserve exact bytes. A nil result only matches the reviewed
   declaration. Never compute the expected hash from the submission.
5. For a future result call `ReviewJellyfinBuild(expected, rawJSON, claimsJSON, ociManifestBytes)`.
   Supply an independent expected candidate, platform, input digest,
   builder, publisher, attestor, project repository and platform leaf digest.
   Identity fields are opaque local comparison IDs. A future verifier must
   bind them to authenticated identities and signed subjects and materials.
   Never accept a self-asserted signer. A leaf alone cannot confirm CPU
   architecture. No config or layers are read.

Every output result is HOLD, including `ErrBuildUnverified` on exact match.
Authenticated source-to-output provenance requires separately authorized
verification. Bit-for-bit reproducibility additionally requires independent
rebuilds and byte comparison. Neither was performed.

From core/backend run `GOPROXY=off go test -race ./internal/apppackage/upstreamlock -run TestJellyfin`.
Synthetic test declarations are unsigned and confer no trust.
