# DS3 integration of Backup #101

Merge parents: DS3 `072847be342d65bebc81b8d36fbbc007c6345597`, main `b42eef958aff7a401076ae7bab283dcdb041f9ee`.

The original DS3 AppLayout, navigation, expressive summary and recent activity remain. The accepted first-protection checklist and setup preview are integrated using the shared shape tokens; section shortcuts restore focus to the existing navigation. Stale states remain explicitly last known and the destination must be selected again if the previously selected drive becomes unavailable.

Evidence uses Chromium on the synthetic standalone Backup 0.16.0 browser fixture with canonical theme and root shape tokens. Captures show desktop 1440×900 and compact 390×844, light and dark; zoom images are 200% root text, not native browser zoom. Restore zoom captures show the focused recovery instructions link after keyboard navigation. Stale empty captures scroll the actual checklist into view. Historic #101 images are retained separately and do not prove this merge.

No real backup, restore, signed installation or Debian/systemd lifecycle was exercised.
