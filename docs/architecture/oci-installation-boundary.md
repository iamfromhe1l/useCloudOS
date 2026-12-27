# ADR: OCI installation boundary for useCloudOS

Status: draft; default-policy lifecycle verified on a disposable Debian Engine. Scope: real-engine milestone — installing and managing versioned OCI images as Core-registered apps on a disposable Debian Engine.

## Context

Core's `appruntime.OCI` adapter (existing code) already talks to the Engine over a Unix socket HTTP API and manages only platform-owned containers: it labels containers with `io.usecloud.app`/`io.usecloud.version`, refuses to manage containers whose app label does not match, pulls images through the Engine API, applies safe defaults (CapDrop ALL, no-new-privileges, no privileged mode, restart policy), and supports only two network states — none, or explicitly granted LAN+Internet together (bridge). Persistent app data is a bind mount of the app-owned `DataPath` at `/data` by default when `storage.app-data` is granted.

Containers remains an optional, separate application with its own Docker service, UI and socket access. This milestone must not depend on Containers, must not reuse its broad socket permission, and must not share its service.

## NAS-first integration of upstream products

The Debian installable layer precedes any separately approved ISO. Storage,
SMB/Family and recovery underpin the OCI and upstream ecosystem waves.
Remote access, clients, AI and VMs follow later. This direction does not approve
changes to security policy. Core owns lifecycle, independent apps own features.
An official upstream source alone establishes neither package trust nor safe
deployment.

### Restricted single-container profile (synthetic acceptance only)

Optional `runtime.config` is a closed, nonempty object for `container` only.
Example fragment with an illustrative digest, requiring a declaration of
`storage.app-data` in the surrounding manifest:

```yaml
runtime:
  type: container
  image: example.invalid/team/service@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
  internalPort: 8080
  config:
    env: { LANG: C.UTF-8, LOG_LEVEL: warn, TZ: UTC }
    dataTarget: /config
```

- Require a lowercase named SHA-256 pin (64 lowercase hex digits, 512 total
  characters maximum, no tag or explicit registry port). Reuse the group
  candidate grammar without admitting groups. Pin syntax does not authenticate
  an image or guarantee platform support.
- Supply one or both fields. If present, `env` has one to three public literals:
  `LANG` (C, C.UTF-8, en_US.UTF-8), `LOG_LEVEL` (error, warn, info), `TZ`
  (UTC, Etc/UTC). Core sorts keys and sends separate literal assignments.
  No interpolation, file lookup, arbitrary variables or secret input. Values
  are package, registry/API and Engine metadata. Never put secrets here or
  echo assignments in UI or logs. Image defaults and application logs remain
  under upstream control.
- The only targets are `/data` (default), `/config`, `/app/data` and
  `/var/lib/app`. Core's existing root checks and Manager placement own the
  source. Require an existing canonical app directory without symlink aliases
  and use a nonrecursive bind only under the live grant. No host path input.
  Refuse implicit image volumes except an exact granted override. An image
  requiring that volume fails closed on recreation after revocation.
- The adapter requires a verified registry record with publisher key and
  package digest. Package inspection and registration do not promise startup.
  Manager retains current trust, update and grant checks. Before start, compare
  observed ownership, version, package label, image reference, supplied env
  and actual mounts. Labels are consistency checks within the trusted Engine,
  not signature evidence. Disable daemon restart for this profile so Core
  controls re-entry. Legacy manifests retain their restart policy and tags.
- This profile requires `NetworkMode: none`. Reject either network permission
  in the manifest or grants. Before start and when reporting status require
  an explicit observed `none`, including after a failed container removal.
  Paired bridge grants remain available only to legacy single containers.
- No new permission, host port, socket, group network, secret provisioning
  or generated ingress. No readiness claim for Jellyfin or Immich. The earlier
  Debian results below cover legacy behavior only. Verify Engine API support
  for nonrecursive mounts, image volume handling, host placement and restart
  after revocation on a separately authorized disposable stand before rollout.

## Current implementation vs future enforcement

- **Current:** cached preflight, synthetic Engine tests, and an executed graceful OCI lifecycle on disposable Debian as recorded below. Explicit digest pins are accepted; legacy mutable tags still work. The cached check adds no application privileges, registry traffic, or storage access.
- **Future (pending real tests):** enforcing digest pinning for new installs, full architecture preflight against real manifests, and the acceptance protocol below. The lexical helper only recognizes an explicit SHA-256 suffix; it does not validate names, verify digests or establish artifact trust. Existing tag-based installations are unchanged.

## Decision

- **Identity:** install and update paths should use an immutable digest-pinned reference so reinstall/update resolves to the same artifact. Existing code pulls by the manifest image string; mandatory pinning for new installs is proposed; explicit pins were verified end to end on a real Engine.
- **Architecture:** before install, the target image's platform should be checked against the host engine; a verified descriptor excluding the host platform yields a distinct unsupported-platform state. Unreachable Engine, missing authentication, or unavailable metadata is not an architecture mismatch. The existing cache-only startup guard returns a specific error before mutation. A distinct public status and checking uncached manifests are not implemented.
- **Owned data:** with `storage.app-data`, data lives at the app-owned `DataPath` bind-mounted at `/data` by default and should remain across stop and version replacement. Default uninstall should preserve data; explicit destructive removal stays separate.
- **Network policy:** default `NetworkMode: none`; only the existing explicit LAN+Internet grant (bridge) is allowed; partial or ambiguous grants are refused explicitly.
- **Lifecycle:** start/stop/remove/status go through the registry-facing adapter only. Upgrade requires the app stopped, then container replacement. A recorded pin is a candidate for manual reinstall, not a promise of safe rollback or compatible application data. No arbitrary Docker options, host mounts, or socket grants.

## Acceptance protocol (disposable Debian Engine, local synthetic A/B fixtures)

Setup: one disposable Debian Engine, two local synthetic fixtures A and B with exact recorded image digests, and app-owned `/data` content recorded before and after each step. If test distribution is needed, use an isolated fixture registry inside the stand. Do not mount the Engine socket into the app. No production changes; evidence is limited to the recorded commands and outputs actually run in this environment — no unverified transcripts.

| #   | Theme                            | Acceptance                                                                                                                                                                                              |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Immutable identity               | Install A by recorded digest; restart and replace A→B; each retains its own recorded digest.                                                                                                            |
| 2   | Mutable tag move                 | Moving the tag after recording does not alter either fixture's recorded reference.                                                                                                                      |
| 3   | Owned data                       | `/data` content matches recorded state across stop/start, A→B replacement, and default uninstall.                                                                                                       |
| 4   | Network policy                   | Default install is `none`; explicit paired LAN+Internet grant yields bridge; partial grant refused explicitly.                                                                                          |
| 5   | Cached mismatch                  | A cached image with a known host/image platform mismatch is refused with the specific mismatch error before any container mutation; do not assume a distinct public status.                             |
| 6   | Unknown/skipped probe (optional) | Missing image or missing cached metadata produces no mismatch decision; normal Engine selection continues. Record which condition was exercised.                                                        |
| 7   | Uncached mismatch                | A real uncached image without a matching distribution manifest stays a normal Engine selection failure unless that handling is later implemented.                                                       |
| 8   | Ownership & socket               | Only app-labeled containers are managed; no Containers dependency, no shared socket permission, registry manifest remains source of truth.                                                              |
| 9   | Cleanup & evidence               | After confirming retained data, destroy only the disposable stand and its synthetic fixtures. Archive tested commit, Debian and Engine versions, recorded pins, exit codes, and fixture data checksums. |

### Executed: Debian 13, graceful fixture lifecycle

The [exact GitHub Actions run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47442997400) built Core and the package CLI from `529b3e1537b9e7f2aa76f03a05c39a5ec7f6d103` and booted a disposable Debian 13 amd64 guest (kernel `6.12.111+deb13-cloud-amd64`, Docker `26.1.5+dfsg1`). The locally signed packages used an isolated fixture registry and a new test owner. No production service or data was used.

- An authenticated install returned HTTP 201 and ran the signed A image by its recorded digest even after its original tag moved to B.
- Restart returned 204 (3 s) and retained A; signed update returned 204 (5 s), switched to B by digest, and retained byte-identical app data.
- Default uninstall returned 204 (1 s), removed the container and registry entry, and left the original app-owned file byte-identical.
- Engine inspection verified no network in the default configuration, dropped capabilities, no-new-privileges, no privileged mode or socket mount, and a single app-owned bind at `/data`.

This was a graceful synthetic container test through the actual Core HTTP API, not a browser Store test or acceptance for arbitrary images. This specific run covered only the default network state; the separate grant-policy test is recorded below. A [separate unresponsive-fixture run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47438815629) lost the HTTP response at restart (curl 52). Its cause and post-request state were not verified, so it remains a separate resilience check. No real-registry interoperability, rollback or destructive data ownership scenario is implied by these results.

### Executed: slow restart and network grant policy

The [Debian network grant run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47464806549) built Core from `d58a5e470f568c2b6578cc71e3eaf2f1af178036` and repeated the signed lifecycle with a slow-stop A fixture. Restart returned HTTP 204 in 14 s and readback showed a new container start timestamp, with the application running both immediately and after 3 s. The update and default uninstall succeeded and left the synthetic file byte-identical. The restart-only 45 s write deadline is covered by targeted Go tests; the live elapsed time was below the former 15 s server default, so this run does not demonstrate recovery past that threshold.

The same job used two other signed fixture IDs to verify default grant handling at the real Docker Engine. Core started the paired LAN+Internet fixture in `bridge` mode, with no mounts, added capabilities or privileged runtime settings. Core registered the LAN-only fixture with a failed application status and no container was created. Both synthetic registry entries were removed after the checks. The apps did not send traffic; this verifies configured policy, not reachability, firewall rules or registry authentication. The additional cached platform case is recorded below.

### Executed: cached platform mismatch

The [cached architecture run](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47470809324) rebuilt exact Core `d58a5e470f568c2b6578cc71e3eaf2f1af178036` on a disposable Debian 13 amd64 Engine. The test cached a local digest-pinned Linux ARM64 image containing only a text marker, then submitted a signed fixture through the authenticated install API. Core registered the attempted install with a failed status and logged the explicit architecture mismatch. Docker inventory contained no container for that fixture. The test removed the synthetic registration and no fixture image code was executed for this case.

This verifies a known incompatible, already-cached single-platform image. It does not test multi-platform distribution manifests, remote or uncached platform selection, or a dedicated user-facing status. The previous lifecycle and network-grant checks also passed in this run.

## Consequences

One finite slice: install → run → update → default uninstall of digest-pinned synthetic fixtures on a disposable Debian Engine, validated against the matrix above. Broader networking modes, remote registry authorization, and in-place rollback are deferred. Introducing a pin requirement for new installations needs a deliberate compatibility path for existing tag-based installs and the real Engine fixture acceptance above before it can be claimed complete.
