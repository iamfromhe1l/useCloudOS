# Household migration inventory · UC-112

Acceptance scope: an ordinary user can open a read-only checklist through
Settings → Apps, distinguish reinstalling packages from protecting shared
files and private application/platform data, see installed optional apps
from the existing registry and explicitly download a portable reference.
Nothing installs, restores, imports, moves data, changes access or fetches
any new endpoint. The screen is not a backup or proof of recovery.

Base `ed24530ab68845f75e7107084663a868f7b7b209`. Debian 13 x64
Cloud Chromium 156.0.8078.79. Actual browser captures with synthetic
GET fixtures (Files and Backup manifests as identity fixtures, not live
applications). The existing Apps management view has one entry link.
The focused migration view has no management controls. Back restores focus
to that entry; the URL remains under the Apps tab. No extra registry
fetch is initiated by the migration observer.

| Profile       | Entry                                    | Inventory                                    | Checklist                                    | Confirmed empty                          |
| ------------- | ---------------------------------------- | -------------------------------------------- | -------------------------------------------- | ---------------------------------------- |
| Compact light | [PNG](compact-light-migration-entry.png) | [PNG](compact-light-migration-inventory.png) | [PNG](compact-light-migration-checklist.png) | [PNG](compact-light-migration-empty.png) |
| Compact dark  | [PNG](compact-dark-migration-entry.png)  | [PNG](compact-dark-migration-inventory.png)  | [PNG](compact-dark-migration-checklist.png)  | [PNG](compact-dark-migration-empty.png)  |
| Desktop light | [PNG](desktop-light-migration-entry.png) | [PNG](desktop-light-migration-inventory.png) | [PNG](desktop-light-migration-checklist.png) | [PNG](desktop-light-migration-empty.png) |
| Desktop dark  | [PNG](desktop-dark-migration-entry.png)  | [PNG](desktop-dark-migration-inventory.png)  | [PNG](desktop-dark-migration-checklist.png)  | [PNG](desktop-dark-migration-empty.png)  |

The compact after-review correction keeps Back visible together with the
focused heading. The download is reachable before the Dock, the checklist
can be scrolled and the existing management view remains available on return.
These are actual evidence captures, not canonical baseline replacements.

## Inventory and data boundary

Only the registry's optional application records are considered. Built-in
shell destinations are excluded. A pure projection selects canonical
app IDs and conservative portable display names/versions. Ambiguous labels
(URL/path/email/control/multiline characters), arbitrary version build
metadata, invalid IDs and duplicate records are not copied into the
inventory. Missing or omitted fields are not inferred. A partial list is
marked on screen and in the suggested filename. No registry, manifest or
configuration objects are serialized wholesale. Display names and IDs are
still user-visible metadata: review the list before sharing it.

The user-activated JSON download projects only the displayed app identity
fields, not configuration, access or credential records, URLs, paths,
environment variables, publisher material, error strings or personal files.
The interface warns immediately before Download that names and IDs may
themselves be sensitive and should be reviewed before sharing.
There is no import. No download from unconfirmed, missing or empty inventory.
Cached or paused/error/refetch states show last-known values with a warning.
The screen is not a live availability/compatibility or data-backup check.

The unit tests prove field projection, partial and invalid input handling,
and cache-only observation with unavailable/empty/cached/pending/paused/error
and recovery state transitions. Browser tests enter from Home Dock, exercise
real Tab and Enter, verify generated file bytes and focus on return, no
extra registry reads while viewing, no modifying API requests, and axe
serious/critical = 0 in both tested themes and viewports. No actual move,
live system, backup validation, native screen reader or physical touch
device was tested.

The adjacent OCI lifecycle regression found that the previous entry label
contained the reserved application action word "Open". The entry now reads
"Prepare migration checklist"; the existing lifecycle assertion stays intact.
The four updated entry PNGs were reviewed, and all twelve other captures
matched the previous run byte-for-byte. The 28 focused migration, Store
details and OCI lifecycle browser cases passed on the final label.

C follow-up: Download remains keyboard-focusable with aria-disabled and a
strict handler guard during unconfirmed registry states. The currently
focused button is scrolled into view when its availability changes; no
focus is moved from another element. A real keyboard case holds a refresh,
presses Enter/Space during unavailable states without a download, observes
failure and recovery, confirms another focus target is not stolen, and
finally downloads after recovery. A visible semantic focus outline remains
on the disabled action. The privacy warning sits immediately before Download.
[Compact held refresh](compact-light-migration-refresh.png) and
[desktop held refresh](desktop-light-migration-refresh.png) are new.
Only affected evidence was replaced; six original PNGs were byte-identical.
