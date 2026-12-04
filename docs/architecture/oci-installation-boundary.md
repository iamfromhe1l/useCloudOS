# ADR: OCI installation boundary for useCloudOS

Status: draft. Scope: upcoming real-engine milestone — installing and managing versioned OCI images as Core-registered apps on a disposable Debian Engine.

## Context

Core's `appruntime.OCI` adapter (existing code) already talks to the Engine over a Unix socket HTTP API and manages only platform-owned containers: it labels containers with `io.usecloud.app`/`io.usecloud.version`, refuses to manage containers whose app label does not match, pulls images through the Engine API, applies safe defaults (CapDrop ALL, no-new-privileges, no privileged mode, restart policy), and supports only two network states — none, or explicitly granted LAN+Internet together (bridge). Persistent app data is a bind mount of the app-owned `DataPath` at `/data` when `storage.app-data` is granted.

Containers remains an optional, separate application with its own Docker service, UI and socket access. This milestone must not depend on Containers, must not reuse its broad socket permission, and must not share its service.

## Current implementation vs future enforcement

- **Current:** cached preflight and synthetic Engine tests only. Explicit digest pins are accepted; legacy mutable tags still work. The cached check adds no application privileges, registry traffic, or storage access.
- **Future (pending real tests):** enforcing digest pinning for new installs, full architecture preflight against real manifests, and the acceptance protocol below. The lexical helper only recognizes an explicit SHA-256 suffix; it does not validate names, verify digests or establish artifact trust. Existing tag-based installations are unchanged.

## Decision

- **Identity:** install and update paths should use an immutable digest-pinned reference so reinstall/update resolves to the same artifact. Existing code pulls by the manifest image string; pinning for new installs is proposed, not yet verified against a real Engine.
- **Architecture:** before install, the target image's platform should be checked against the host engine; a verified descriptor excluding the host platform yields a distinct unsupported-platform state. Unreachable Engine, missing authentication, or unavailable metadata is not an architecture mismatch. The existing cache-only startup guard returns a specific error before mutation. A distinct public status and checking uncached manifests are not implemented.
- **Owned data:** with `storage.app-data`, data lives at the app-owned `DataPath` bind-mounted at `/data` and should remain across stop and version replacement. Default uninstall should preserve data; explicit destructive removal stays separate.
- **Network policy:** default `NetworkMode: none`; only the existing explicit LAN+Internet grant (bridge) is allowed; partial or ambiguous grants are refused explicitly.
- **Lifecycle:** start/stop/remove/status go through the registry-facing adapter only. Upgrade requires the app stopped, then container replacement. A recorded pin is a candidate for manual reinstall, not a promise of safe rollback or compatible application data. No arbitrary Docker options, host mounts, or socket grants.

## Acceptance protocol (disposable Debian Engine, local synthetic A/B fixtures)

Setup: one disposable Debian Engine, two local synthetic fixtures A and B with exact recorded image digests, and app-owned `/data` content recorded before and after each step. If test distribution is needed, use an isolated fixture registry inside the stand. Do not mount the Engine socket into the app. No production changes; evidence is limited to the recorded commands and outputs actually run in this environment — no unverified transcripts.

| # | Theme | Acceptance |
|---|---|---|
| 1 | Immutable identity | Install A by recorded digest; restart and replace A→B; each retains its own recorded digest. |
| 2 | Mutable tag move | Moving the tag after recording does not alter either fixture's recorded reference. |
| 3 | Owned data | `/data` content matches recorded state across stop/start, A→B replacement, and default uninstall. |
| 4 | Network policy | Default install is `none`; explicit paired LAN+Internet grant yields bridge; partial grant refused explicitly. |
| 5 | Cached mismatch | A cached image with a known host/image platform mismatch is refused with the specific mismatch error before any container mutation; do not assume a distinct public status. |
| 6 | Unknown/skipped probe (optional) | Missing image or missing cached metadata produces no mismatch decision; normal Engine selection continues. Record which condition was exercised. |
| 7 | Uncached mismatch | A real uncached image without a matching distribution manifest stays a normal Engine selection failure unless that handling is later implemented. |
| 8 | Ownership & socket | Only app-labeled containers are managed; no Containers dependency, no shared socket permission, registry manifest remains source of truth. |
| 9 | Cleanup & evidence | After confirming retained data, destroy only the disposable stand and its synthetic fixtures. Archive tested commit, Debian and Engine versions, recorded pins, exit codes, and fixture data checksums. |

## Consequences

One finite slice: install → run → update → default uninstall of digest-pinned synthetic fixtures on a disposable Debian Engine, validated against the matrix above. Broader networking modes, remote registry authorization, and in-place rollback are deferred. Introducing a pin requirement for new installations needs a deliberate compatibility path for existing tag-based installs and the real Engine fixture acceptance above before it can be claimed complete.
