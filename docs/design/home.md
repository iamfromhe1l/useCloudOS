# Desktop Home

Home prioritizes everyday actions: installed desktop-enabled app launchers precede
system launchers, followed by the small Your cloud overview. At 390 × 844 the
ordinary fixture exposes launchers, server response and data space before the dock
without scrolling. Launchers retain canonical registry identity, single-click
navigation and the existing keyboard/touch/context menu. A successful empty
installed registry offers Explore the Store; an unavailable registry does not
imply there are no apps.

The launcher grid retains five columns when space permits but reflows to
fewer columns when the available width or enlarged rem sizes require it.
Compact flexible columns remain unchanged. Home keyboard targets keep
scroll margins so labels and focus outlines can clear the workspace edges.
See [UC-097 reflow evidence](evidence/home-launcher-reflow/README.md).

The server summary reflects the existing system-information query, not a
whole-system health or connectivity guarantee. Data space is shown only for a
valid reported /data capacity; absence, errors and invalid values never substitute
the root filesystem. This is a reported filesystem, not an aggregate inventory,
a guarantee of where every app writes, or a disk health reading.

Technical details is a native, initially closed disclosure. It retains the named
twelve-column layout: server 5/resources 7, storage 4/apps 4/system 4. One 16px
gutter and bounded 1280px desktop. Medium uses logical two columns; compact
stacks. Computed named areas must not overlap. Identity, CPU/RAM, reported
filesystem capacity, registry counts and OS/kernel remain accessible here; build
information remains in Settings. No new query endpoints or permission changes.

The Home browser tests use local synthetic fixtures, not live installations or
real disk measurements. The historical frontend-preview benchmark is evidence
for its pinned revision and its old Home readiness condition; a new performance
baseline would need to explicitly opt into the technical disclosure or use the
new overview readiness criterion.

Failed overview or registry reads offer a local Retry action for the failed query only. Cached launchers remain available with a last-known warning; cached server/storage values are not shown as current after a failed refresh. During retry the button is inert, and it remains focused on recovery until focus moves naturally. Automatic recovery does not move focus. The registry continues its existing automatic refresh; the system and storage queries retain their existing refetch policies. Technical cached system and app values are explicitly labelled last known.
