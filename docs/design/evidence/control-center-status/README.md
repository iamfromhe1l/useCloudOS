# Control Center: truthful status and recovery

Scope: existing Control Center only. The identity badge reports the system
information query, not the health of the host or every service. Pending is
Checking; a failed read is Unknown, never Offline. Cached hostname and OS are
marked last known. Successful application counts (including zero) are distinct
from an unknown or stale registry. System storage explicitly refers to /;
invalid or absent capacity is not replaced by another mount. Notifications
distinguish current empty events, unavailable reads, and last-known events.

Each unavailable query has a keyboard-operable Retry using the existing query
refetch; an absent or invalid system storage report can also be retried. Pending
retry prevents duplicate activation and retains focus through recovery until
the user moves focus. Automatic background recovery does not move focus. The
existing Theme, Settings, and modal controls keep their behavior.

The [functional browser test](../../../../core/frontend/tests/control-center-honest-status.spec.ts)
uses synthetic HTTP fixtures, exercises opening from Home, initial failures,
independent delayed retries, cached registry refresh/recovery, focus, escape,
and axe. It captures actual screenshots in the ignored Playwright output
directory at all four viewport profiles and both themes. Unit tests cover
pending, invalid system capacities, cached zero/empty and stale recovery.

The existing eight Control Center visual-shell references overlap pending
PR #58. They must be reviewed and recaptured after its acceptance, on the
resulting main with the locked canonical Chromium renderer. No existing PNG
or screenshot tolerance is changed by this code-only stage. No live host,
actual application lifecycle, disk operations, or permissions were tested.
