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

## Household-friendly locations (UC-093)

Settings → Storage names the reported paths `/` and `/data` as System space
and Data space. Other reported paths retain their identity under Other space;
the raw path and filesystem type remain visible and available to assistive
technology. The names do not assert that the paths are distinct disks.
A successful nonempty, settled reading without `/data` explicitly says Data
space not reported. No other capacity substitutes for it; there is no such
assertion during a pending, paused or failed read. The successful empty reading
retains its existing separate state. Counts, percentages, order of readings,
refresh and error behavior are unchanged. No per-app limits or disk health
are inferred. See [reviewed synthetic screenshots](evidence/settings-storage-friendly-labels/README.md).

When a read is paused, the action says Waiting… and remains focusable but
inert. First reads explain that storage information is unavailable until the
read resumes; cached values are explicitly last known and unconfirmed, including
cached empty lists. A normal in-progress refresh of cached values identifies
them as last known. Successful empty responses are not labelled missing data
space, and a later successful `/data` record removes the missing-data notice.
The query contract and refetch policy are unchanged; fixture-only online/offline
tests exercise resume and focus.
