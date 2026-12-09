# Store

Discovery toolbar/search → real featured application → real catalog cards.
No fabricated apps, ratings, screenshots, categories or install progress.
Sideload is secondary under Store options; functionality remains intact.

Card: canonical icon/name/description/publisher trust/action. Version/runtime
are secondary detail information. Detail: identity/action, description,
requested permissions and version/runtime/publisher. Back returns catalog.
Installed version offers Open; different version offers Update through the same
permission/trust confirmation. Installing remains pending through registry refresh.

Catalog exposes latest SemVer per app; install is bound to the reviewed package
digest so multiple local package versions cannot silently select a different
artifact. This is a narrow correctness fix, not a platform redesign.
Signed, verified, unsigned and revoked semantics remain server authoritative.

OCI installations retain their registered runtime status in the catalog. If the
runtime failed, the card shows the service diagnostic and links to Settings → Apps
for existing lifecycle and removal controls. Headless OCI applications also
link to their management page. The Settings Apps card applies the same rule:
headless or failed container applications offer lifecycle and removal controls
without an Open link, because their application window has no interface to open.
A successful registration alone does not indicate that the service started.
The current screenshots and browser regression scenarios use synthetic HTTP
responses with the generic failed-service diagnostic; a platform incompatibility
can also be presented as ordinary diagnostic text.

Store and Settings Apps expose the registered runtime state, not a guarantee
of service health. Failed may also reflect publisher trust policy. Administrators
authorize install/update, lifecycle, permission and removal actions; ordinary
users can read management information but cannot perform those mutations.
Removal retains application data by default; deletion is a separate explicit
choice. See the [user guide](../users/oci-apps.md) and the
[fixture evidence and provenance](evidence/oci-store/README.md).

## Catalog discovery milestone

- All apps stays usable independently of the installed-app registry. Search by
  name, description or author combines with the Installed filter.
- Installed shows only catalog entries with a matching installed application;
  it does not replace Settings → Installed Applications for sideloaded apps.
  Initial registry loading and unavailable registry data are different from an
  empty result. Returning from a detail preserves the query and filter.
- Acceptance: one featured entry without duplication, stable filters during
  refresh, keyboard and touch interaction, reviewed light/dark compact and
  desktop layouts, and unchanged install/update confirmation.

Chromium visual evidence with a fixture catalog and registry:
[desktop dark](evidence/store-discovery/desktop-dark.png) and
[compact light](evidence/store-discovery/compact-light.png).

When the installed registry refresh fails, Store keeps the last known
Installed results and offers Retry. Returning from a catalog detail restores
keyboard focus to its card or to search if the card is no longer present.

Registry refresh error with fixture API in Chromium:
[desktop dark](evidence/store-discovery/refresh-error-desktop-dark.png) and
[compact light](evidence/store-discovery/refresh-error-compact-light.png).
