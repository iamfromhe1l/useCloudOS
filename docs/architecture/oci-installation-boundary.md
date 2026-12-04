# ADR: OCI installation boundary for useCloudOS

Status: draft. Scope: next standalone milestone — installing and managing versioned OCI images as Core-registered apps.

## Context

Core's `appruntime.OCI` adapter (existing code) already talks to the Engine over a Unix socket HTTP API and manages only platform-owned containers: it labels containers with `io.usecloud.app`/`io.usecloud.version`, refuses to manage containers whose app label does not match, pulls images through the Engine API, applies safe defaults (CapDrop ALL, no-new-privileges, no privileged mode, restart policy), and supports only two network states — none, or explicitly granted LAN+Internet together (bridge). Persistent app data is a bind mount of the app-owned `DataPath` at `/data` when the `storage.app-data` permission is granted.

Containers remains an optional, separate application with its own Docker service, UI and socket access. This milestone must not depend on Containers, must not reuse its broad socket permission, and must not share its service.

## Decision

- **Identity:** the registry manifest is the single source of truth. A container is identified by name derived from the app ID and labeled with app ID and manifest version. Install and update paths must use an immutable, deterministic image identity (digest-pinned reference recorded by the registry) rather than a mutable tag alone, so reinstall/update resolves to the same artifact. Existing code pulls by the manifest image string; digest pinning is proposed behavior, not yet verified in a real test.
- **Architecture compatibility:** before install, the target image's platform must be checked against the host engine. If a verified platform descriptor excludes the host platform, refuse with a distinct unsupported-platform state. An unreachable Engine, missing authentication, or unavailable metadata is not an architecture mismatch. This preflight is proposed, not existing code.
- **Owned data:** with `storage.app-data`, data lives at the app-owned `DataPath` bind-mounted at `/data` and is retained across stop and version replacement. Default uninstall should preserve data; explicit destructive removal remains separate.
- **Network policy:** least privilege by default (`NetworkMode: none`). Only the existing explicit grant of LAN and Internet together (bridge) is allowed; partial or ambiguous grants are refused with an explicit error, as existing code already does.
- **Lifecycle:** start/stop/remove/status go through the registry-facing adapter only. Upgrade requires the app to be stopped, then container replacement (existing code); a previously recorded digest is a candidate for manual reinstall, not a promise of safe rollback or compatible application data. Automated rollback is out of scope. No arbitrary Docker options, host mounts, or socket grants.

## Assumptions (explicit)

- The disposable stand uses a local Engine and controlled synthetic artifacts. Engine reachability and compatible platform metadata must be verified independently.
- Digest pinning and architecture probing are new behavior to be implemented and tested; everything else cited above exists in `core/backend/internal/appruntime/oci.go`.

## Acceptance matrix (disposable Debian Engine, synthetic app, no production changes)

| Theme | Acceptance |
|---|---|
| Immutable identity | Reinstall and restart retain A’s pin; an intentional update to B uses B’s distinct pin. Moving a tag does not alter either recorded reference. |
| Architecture | Image without host-arch manifest is refused with a clear unsupported-architecture state. |
| Owned data | Fixture data written to `/data` survives stop/start, version replacement, and default uninstall. |
| Network policy | Default is `none`; bridge only with explicit LAN+Internet grant; partial grant is refused explicitly. |
| Lifecycle | Update requests app-managed stop and replacement. Failure does not present an unverified new image as running. No automated rollback claim. |
| Boundary | No Containers dependency; no broad socket permission shared; registry manifest is the source of truth. |

## Consequences

A single finite slice: install → run → update → default uninstall of one synthetic digest-pinned app on a disposable Debian Engine, validated against the matrix above. Broader networking modes, remote registry auth, and in-place rollback are deferred.

Initial branch work is a lexical helper for the explicit SHA-256 digest
suffix only. It is not name validation, digest verification, artifact
trust, or policy enforcement. It does not change existing tag-based
installations. Introducing a requirement to pin a new installation needs
a deliberate compatibility path and real Engine fixture acceptance.
