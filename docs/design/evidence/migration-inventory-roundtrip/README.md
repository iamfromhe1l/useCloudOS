# UC-112/114 inventory round-trip

Original #98 and #99 were merged with green CI. Their browser tests cover
export and local review separately; the parser unit test covers the shared
shape. The new browser regression opens the existing Settings migration
checklist, downloads an actual synthetic inventory, checks the projected
metadata/no private fields, and chooses exactly that local file in Store in
another independent browser context. The source and destination have
different fictional registry/catalog responses.

Four entries: matching installed Containers, Files installed at a different
version, missing Backup offered separately, missing Hello not offered.
The test verifies the explicit compatibility limitation, follows a manual
Backup package review, returns to the focused row with its inventory intact,
and checks that all requests are local GETs. No package is installed.

Actual built-preview Chromium captures: compact light (390×844) and desktop
dark (1440×900), scrolled to the download/comparison. Both profiles passed,
including shell geometry and serious/critical axe. Boundary unit tests ensure
that a 257-entry registry produces a marked partial 256-entry inventory that
the existing local review accepts. No real server, device, package transfer,
network import, data or backup restoration was performed. Native NOT RUN.
