# Jellyfin 12.4 offline argument plan

Run from the repository root with Node 24. No dependencies or daemon required.

```sh
node scripts/build/jellyfin-plan.mjs
node --test scripts/build/jellyfin-plan.test.mjs
```

**Expected exit 1 with HOLD and empty steps.** The CLI reads the adjacent
source-only declaration and rejects all arguments. It has no execute mode,
digest override or complete project lock. It produces no files. The existing
official GHCR [metadata review](../../core/backend/internal/apppackage/upstreamlock/README.md)
remains on provenance HOLD.

## Exact input boundary

The [Go contract](../../core/backend/internal/apppackage/upstreamlock/jellyfin-build.md)
owns the schema and comparison. Both UTF-8 files preserve Go encoding/json/v2
Marshal bytes, including field order and no trailing newline. Do not format
or reserialize them. The Node renderer compares a bounded buffer to fixed
fingerprints of independently generated Go vectors. It cannot approve
another document, even one with the same parsed fields.

- jellyfin-inputs.json.bytes is JellyfinBuildSources(). Its digest identifies
  an incomplete document only. The CLI lists the 15 unresolved fields and
  the missing independent lock. Unknown bytes yield a generic HOLD.
- jellyfin-synthetic.json.bytes is the unsigned syntheticInputs() fixture
  from jellyfin_build_test.go. Only syntheticPlan renders its inert argv
  with SYNTHETIC_PLAN_ONLY and provenance HOLD. The CLI rejects this fixture.
  The example tool versions are synthetic and unsuitable for installation.

For parity checks, marshal each Go constructor independently and compare
the bytes to the corresponding file. Pass the fixed digest from the planner
and the file bytes to CheckJellyfinBuildInputs. Expect ErrBuildInputs for
the first and a declaration match only for the second. Any byte change
requires new independent review. Never derive an expected digest from a
submitted file.

A future real plan requires a separate handoff from CheckJellyfinBuildInputs
with an independently reviewed commitment to the complete declaration.
There is deliberately no such handoff today. Recipe and Toolchain must
cover the offline adaptation and all its tools. Independently check the
base manifests, resolved inventories, APT snapshot, FFmpeg and every extra
download against actual material bytes. Keep publisher, builder, attestor,
project repository and output digest in the separate JellyfinBuildClaims
contract. No publisher has been selected.

## Upstream basis

- [Server v12.4](https://github.com/jellyfin/jellyfin/commit/83d0d0e7f76e23e2e085c8ff67d28b772d35967d)
  and [Web v12.4](https://github.com/jellyfin/jellyfin-web/commit/0a580ce8df89282dfd120b6d5efb8e106da23bd5)
  are independent commit selections. No Store package version is implied.
- [Packaging Dockerfile](https://github.com/jellyfin/jellyfin-packaging/blob/12a5fb713de032ee311b5ec9c2639293aa329665/docker/Dockerfile)
  is a selected source reference from #229. The Dockerfile field binds its raw
  SHA-256 digest. There is no verified binding of that recipe to the GHCR image.
- Retain the web production build, self-contained Jellyfin.Server Release
  publish for linux-x64 and combined /jellyfin layout. The original Dockerfile
  uses online installers and package indexes, mutable bases and device
  dependencies. Do not run it directly. Omit multiarch, GPU drivers, privileged
  setup, remote caches, publishing, login and release scripts.

## Future execution gates

1. Obtain separate authorization and review the missing inputs. Require fresh
   isolated rootless linux/amd64 stages without host mounts, credentials or
   network. Pre-stage locked npm cache, local NuGet source, APT lists and
   archives. Disable ambient feeds. Review all invoked package/build scripts.
   If required lifecycle hooks or dependencies are missing, stop.
2. Each row of steps is a stage name followed by argv, never shell text.
   Web works in /web and server in its source root. The future recipe must
   preserve upstream config, cache and web environment settings, locale and
   FFmpeg location. Validate the layout, licensing and redistribution terms.
3. Require full provenance (mode=max) with an OCI archive exporter and no
   push. Verify the provenance subject against the resulting linux/amd64
   manifest digest and record the archive byte digest separately. Both
   digests remain null here. Record builder identity, command plan, recipe
   and all materials. Compare independent rebuilds before claiming repeatability.
4. A later trust decision must review the independent publisher, immutable
   repository reference and provenance. The official-only #230 profile must
   continue rejecting the project image. No admission, signature or deployment
   follows from this plan.
