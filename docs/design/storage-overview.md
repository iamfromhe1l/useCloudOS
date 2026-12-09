# Storage overview

Settings → Storage is a read-only view of filesystem usage reported by Core. It
uses the existing `GET /api/v1/storage/filesystems` query and does not introduce
a backend endpoint or action.

## Acceptance criteria

- Display each reported mount point and filesystem type separately, with capacity,
  used space, available space and reported usage percentage where meaningful.
- Do not aggregate capacities across mounts: they may refer to the same filesystem.
  Available space can exclude reserved blocks and need not equal capacity minus used.
- Distinguish initial loading, initial unavailable, successful empty response,
  refresh in progress, failed refresh with last known readings, and recovery.
  Refresh and Retry only request fresh readings.
- Keep the Settings entry point responsive, keyboard-operable and accessible in
  light and dark themes. Use existing Design System 2.0 components.
- Do not claim device inventory or physical disk health. No mounting, formatting,
  disk modification, installation or privileged workflow is in scope.

Core currently reports its configured candidate mount points, not an exhaustive
inventory of devices. See [backend documentation](../development/backend.md).
No physical disk or production host was inspected for this change.

See [browser evidence](evidence/storage-overview/README.md).
