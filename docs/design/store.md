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
For a first installation, direct Install and local sideload converge on the
same consent dialog. It identifies the Store/catalog or selected file,
declared author separately from signing trust, version/runtime, reported
package size (or unknown), container image or external interface when present,
and explicitly states that installed disk, memory and CPU requirements are
not reported. Package size is not an installed-resource estimate. Requested
permissions and their risks remain in the dialog, including an explicit
empty list when none are requested. Cancel closes review without installing
or granting access. Update review and its transaction semantics are unchanged.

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

When a catalog refresh fails while last known results are on screen, Store
keeps those results visible and labels the banner "Could not refresh the
catalog" with "Showing last known results.", so stale data is never presented
as current; the result count stays hidden. When a cached catalog or the
installed-only result has zero matches after its relevant refresh fails, the
empty state explicitly describes last known results and says that current
results are unknown. It does not claim that the catalog is empty or an app
is absent. Retry the failed list (both when both relevant sources fail) to
confirm current contents. Retry is disabled and reads "Retrying…" while the
request is in flight. An explicit successful catalog or installed-app retry
preserves the active query and filter and restores keyboard focus to search
only if the user has not moved focus. Background recovery does not move focus.
When the catalog fails with no data at all, the full "Catalog unavailable"
state is shown instead.

Chromium visual evidence of the stale refresh and retry recovery:

- Stale refresh: [compact dark](evidence/store-search-ux/stale-refresh-compact-dark.png),
  [desktop dark](evidence/store-search-ux/stale-refresh-desktop-dark.png),
  [compact light](evidence/store-search-ux/stale-refresh-compact-light.png),
  [desktop light](evidence/store-search-ux/stale-refresh-desktop-light.png)
- Retry focus: [compact dark](evidence/store-search-ux/retry-focus-compact-dark.png),
  [desktop dark](evidence/store-search-ux/retry-focus-desktop-dark.png),
  [compact light](evidence/store-search-ux/retry-focus-compact-light.png),
  [desktop light](evidence/store-search-ux/retry-focus-desktop-light.png)

## Search and result count

Search matches name, description or author and combines with the Installed
filter. The result count announces the visible matches through a live status
region; it stays hidden while the catalog loads and whenever a refresh fails, so
it never presents stale data as current. With zero matches the same region
announces the empty result without moving focus, and a long query wraps inside
the toolbar instead of widening it. The search field is a plain wrapper rather
than a label, keeping the clear button an independent control. Clearing restores
the full catalog and returns keyboard focus to the field.

Chromium visual evidence with a fixture catalog:

- Clear search: [compact dark](evidence/store-search-ux/clear-search-compact-dark.png),
  [desktop dark](evidence/store-search-ux/clear-search-desktop-dark.png),
  [compact light](evidence/store-search-ux/clear-search-compact-light.png),
  [desktop light](evidence/store-search-ux/clear-search-desktop-light.png)
- Installed filter: [compact dark](evidence/store-search-ux/installed-filter-compact-dark.png),
  [desktop dark](evidence/store-search-ux/installed-filter-desktop-dark.png),
  [compact light](evidence/store-search-ux/installed-filter-compact-light.png),
  [desktop light](evidence/store-search-ux/installed-filter-desktop-light.png)

## Local recipes

Recipes is a separate navigation action, not a catalog search filter or an
installable application. The view reuses the accepted metadata preview and
bundled first-party declarations. It does not change the active query, Installed
filter, result count or package trust/installation semantics. Back restores the
same search/filter and the Recipes button focus; opening again starts without
a selected recipe. The local view is reachable even when the package catalog
cannot be read. Availability stays unknown until the catalog is confirmed.
[Review on this server](catalog-recipes.md#review-on-this-server) compares the
whole collection with the installed registry and catalog independently. See
[Catalog recipes](catalog-recipes.md#store-integration-uc-063) and
[UI evidence](evidence/store-recipes/README.md).

## Friendly application details

The detail view places the requested-access explanation before the application
card and its primary action in the DOM, so the access context is readable ahead
of Open/Install/Update for keyboard and screen-reader users as well as sighted
compact users (WCAG 1.3.2 meaningful sequence). On compact widths this is also
the visual order; on roomy layouts the established desktop presentation, with
purpose and primary action first, is restored through responsive ordering, so
the desktop order is unchanged. Declared
author, signing publisher and package verification status are distinct: an
unsigned package has no signing publisher, and a valid signature alone does
not establish trusted publisher status or grant application permissions.

The access section describes the candidate's requested permissions, not the
installed application's current grants. Install and update instructions differ;
updates preserve the existing review and revoked-permission behavior. Update
history remains visible, with version, runtime and size in a keyboard-accessible
technical disclosure. The existing Store discovery and package-review flow
remain unchanged.

See [synthetic browser evidence](evidence/store-friendly-details/README.md) for
the install, update and already-installed detail states.

When installed-app data has not loaded, installation and update status are
unconfirmed rather than assumed absent. A failed read distinguishes no data
from cached data. A failed catalog refresh qualifies package metadata,
verification, and requested access as last known, even within an open detail.
The detail shows recovery actions instead of potentially misleading install,
update, or open labels until the reads succeed; the existing package-review
and permission logic is unchanged. A successful Retry returns keyboard focus to
the Back control when focus has not moved elsewhere. Identical permission titles
and descriptions are displayed once, without removing any requested permission.

## Optional setup plan (UC-111)

Store → Setup profiles offers Family and Home Server recommendations, then
an optional selection and review step. The plan reads the existing catalog
and registry without initiating any installation or permission change.
Confirmed installed status is distinct from catalog availability; failed,
pending or paused reads are unknown. Each offered package uses the normal
Store detail with a return to the plan. Search and filter remain intact.
The plan lasts while Store is mounted. See the [design contract](profile-preview.md)
and [browser evidence](evidence/store-setup-plan/README.md).


## Review an application inventory (UC-114)

Store options → Review application inventory accepts the existing Settings
export as local JSON, not a package: only the applications list and each
entry's id, optional name and optional version. It shares the exporter's
portable field rules. Unsupported fields, count above 256, files above
256 KiB or malformed JSON are rejected without rendering raw input. An
empty or partial export never proves absence on the old server.

Compare against the confirmed installed-app registry, independently from
the confirmed catalog. A missing, failed, fetching or paused registry
cannot prove absence. An installed package is not necessarily configured
or running, and a different version does not imply upgrade/downgrade.
Only currently offered packages can enter the existing Store detail.
Its Back returns to the same overview and focus (heading if the action
disappears). An unavailable catalog keeps any last-known review control
disabled; recovery never starts installation. The review stays only in
the mounted Store and can be cleared; no uploaded JSON is sent or stored.

See [user guide](../users/moving-server.md) and
[synthetic browser evidence](evidence/household-migration-review/README.md).

## Local import plan

Open Store → Store options → Review GitHub repository or Compose.
The plan has two independent checks. Closing the view discards both.

1. Optionally paste a public GitHub repository root link or owner/repository.
   Only **Check GitHub** sends the normalized name through the existing
   [metadata check](github-importer-preview.md). A branch, fork or archive flag
   cannot establish package provenance. Changing the input or clearing the
   review cancels pending results.
2. In Containers → [Compose preview](compose-preview.md), review excluded
   declarations and copy one literal image reference from the static plan.
   Use **Compare image** in Store. A tag can move. A digest match still
   covers only the declared image, never the service configuration. A partial
   Compose plan stays partial. YAML, issues and service names are not handed
   across app boundaries. Automatic transfer would need a separate contract.
3. Alternatively choose a [local recipe](catalog-recipes.md) to compare each
   proposed ID and version. Recipe requirements come from local metadata.
   No association with the GitHub project or Compose service is inferred.

Comparison uses only the current confirmed Store catalog. A missing, changed
or ambiguous candidate, or a pending or failed catalog read, cannot contribute
publisher or access evidence. The existing package summary describes each
unique exact match. Check the signing publisher separately from the author
and review requested access in Store before any independent install decision.
Reset comparison discards the local choice without repeating a GitHub check.

Browser coverage in core/frontend/tests/store-import-plan.spec.ts uses the built
Containers app and synthetic catalog. It exercises a plan with an excluded
field and manual reference transfer. No engine or registry is required.
