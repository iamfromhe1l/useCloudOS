# Trial evidence after clock rollback

The [before](before) and [after](after) Chromium captures show Overview and Restore for the same synthetic snapshot. Backup started at 12:00 UTC and the recorded trial at 11:59 UTC. The old HTTP fixture exposed a successful result with contentVerified set. The corrected response retains the recorded date and status but omits the unsupported result. Go HTTP tests verify that projection separately.

Production frontend builds at 1440 × 900 and 390 × 844 in both themes were tested with synthetic responses. The corrected flow also checks keyboard navigation, axe and 200% root text size. No host clock change, live repository or external recovery was involved.
