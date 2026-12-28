# Store → Recipes → Explore projects

Chromium, synthetic local catalog and registry. The chooser pairs show the same
keyboard journey from /store at 1440×900 and 390×844 in both themes. Before
uses c2181d1473c10db528349a089d31f6263e509bea. After also shows the first
expanded project with focus on Source. Reflow captures follow keyboard review
of all four projects at 720×450 and 195×422 CSS pixels (200% equivalent).
The test separately doubles root text size. No external links were opened.

Run core/frontend/tests/store-recipes.spec.ts with the desktop and compact
projects and USECLOUD_STORE_RECIPES_EVIDENCE set to a local output directory.
The local runner used system Chromium via Playwright launchOptions.

## Editorial snapshot

The release tags below were checked against GitHub releases/latest and the
LICENSE file at each tag. Store links point to the corresponding tree,
release and license on GitHub. Only explicit link activation leaves Store.
The UI never resolves an image or asks Core to review or install these records.

| Release | License | Requirements reference |
| --- | --- | --- |
| [Immich v4.0.1](https://github.com/immich-app/immich/releases/tag/v4.0.1) | [AGPL-3.0](https://github.com/immich-app/immich/blob/v4.0.1/LICENSE) | [Service layout](https://github.com/immich-app/immich/blob/v4.0.1/docker/docker-compose.yml) |
| [Paperless-ngx v3.6.3](https://github.com/paperless-ngx/paperless-ngx/releases/tag/v3.6.3) | [GPL-3.0](https://github.com/paperless-ngx/paperless-ngx/blob/v3.6.3/LICENSE) | [SQLite variant](https://github.com/paperless-ngx/paperless-ngx/blob/v3.6.3/docker/compose/docker-compose.sqlite.yml) |
| [Syncthing v2.2.0](https://github.com/syncthing/syncthing/releases/tag/v2.2.0) | [MPL-2.0](https://github.com/syncthing/syncthing/blob/v2.2.0/LICENSE) | [Container layout](https://github.com/syncthing/syncthing/blob/v2.2.0/Dockerfile) |
| [Jellyfin v12.4](https://github.com/jellyfin/jellyfin/releases/tag/v12.4) | [GPL-2.0](https://github.com/jellyfin/jellyfin/blob/v12.4/LICENSE) | [Container guidance](https://jellyfin.org/docs/general/installation/container/) |

CatalogRecipe v1 requires package-style versions and has no blocked-only
state. These local notes therefore have no package identifier, dependency
resolver, readiness toggle or registry mapping. Jellyfin keeps its original
two-part tag. Internal services are requirements, never Store dependencies.
The proposed Jellyfin library would be read-only. No such access is granted.
The historical Immich 3.4.2 fixture cannot attest 4.0.1. No image digest,
publisher assurance, installation or server state is inferred for any entry.
