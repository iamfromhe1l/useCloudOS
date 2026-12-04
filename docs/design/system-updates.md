# System Updates

Settings → About identifies the running Core build. This is separate from the
Linux host version in Settings → System and from application versions in Store.
It reads the existing `GET /api/v1/version` endpoint when About is opened; no
update lookup, installation or background polling is performed.

The release or development version comes from the running backend. Unrecorded
commit and build time remain explicitly unrecorded, not inferred. On a read error
the rest of About stays usable and Retry only reads that endpoint again.

Before introducing a Core updater, define supported Debian deployments and
release verification, and show that a disposable host can update and report its
health after restarting Core. Keep application updates separate. Recovery
claims must match what the supported deployment layout and data migrations
actually allow. No test should update the owner's server.
