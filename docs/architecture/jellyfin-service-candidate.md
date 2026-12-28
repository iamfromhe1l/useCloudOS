# Jellyfin single-service candidate

Offline planning only. The original upstream application owns its accounts
and login. No Core SSO, installation, open action, proxy or server is enabled.

## Inputs and ownership

Pass the unsigned declaration, an independent JellyfinSelection and exactly
three platform ServiceArea assignments to groupreview.PlanJellyfin. The
installation generation, expected image reference and explicit library ID
must come from the platform. The test fixture version and repeated hex digits
are placeholders. Matching the name and digest syntax establishes no release
trust. No upstream metadata, signature or archive decision is generated here.

The existing group parser accepts one persistent jellyfin frontend with a
digest pin for exactly `ghcr.io/jellyfin/jellyfin`. The entire reference must
match the independent selection. Short names and other registries are rejected
even for the same digest. The #229 metadata match leaves provenance on HOLD.
Only storage.app-data is declared. It
does not authorize reading any library. The library ID is synthetic and
cannot name a host path. Real selection, authorization, revocation and
alias-free backing are still required before any attachment.

| Container target | Policy | Meaning |
| --- | --- | --- |
| /config | retain-rw | Keep server settings and database across recreation. |
| /cache | disposable-rw | Separate scratch contents may be lost. Keep the area identity stable. |
| /media | selected-ro | Only the explicitly selected library. Never write originals. |

Use Data().CheckPlacement and CheckDisjoint with independent inventory.
Begin binds an attempt to the selected member and retained identity. Advance
checks the complete current area sample before each existing group transition.
Discard interrupted attempts. A simulated remove detaches a container only.
No deletion, backup, migration or rollback follows from these comparisons.

## Internal expectation

[Container layout](https://jellyfin.org/docs/general/installation/container/),
[network defaults](https://jellyfin.org/docs/general/post-install/networking/)
and [monitoring](https://jellyfin.org/docs/general/post-install/networking/advanced/monitoring/)
inform the profile. Probe describes internal HTTP GET /health on TCP 8096,
expecting 200. No probe runs. Startup migrations can delay this response.
It cannot establish playback, login, media access or durable recovery.
Verify the selected image and defaults independently before runtime review.
No LAN opt-in here, host publishing, public URL, discovery, DLNA, privileged
execution, devices or hardware transcoding.

## Presentation handoff

Only Preview() is display input. No endpoint is added. Render the following
as proposed requirements, never observed state.

- review.package = candidate, review.production = blocked, review.lanDefault = default-off.
- configPolicy = retain-rw, cachePolicy = disposable-rw, libraryPolicy = selected-ro.
- login = upstream means the app's own login would be required.
- All other review fields stay unknown, including registration, start,
  interface, retention, configBackup, libraryBackup, mediaBackup and rollback.
  An empty plan has unknown package and empty policy strings. Hide actions.
- Keep archive review separate. Never merge these fields into trusted release
  evidence or derive a successful check from a simulated lifecycle.

The production single-bind profile cannot express these three areas. The
legacy four-service network profile is also inapplicable. Neither is changed.
A separately verified upstream release, signed package, explicit media access
decision and reviewed runtime enforcement remain prerequisites.
