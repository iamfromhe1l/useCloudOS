# Store setup profiles — UC-105

Actual Chromium captures from the existing Store route in a built Core preview.
The **Setup profiles** button opens a read-only mode of #59's ProfilePreview.
It starts with no selected profile, explicitly says that availability and
installed state are unknown, and shows the same curated applications and
their intended uses for Family and Home Server. The prototype's synthetic
availability badges and inclusion switches are not exposed in Store. There
is no app action or new catalog lookup. Back restores the search, filter and
focus; reopening is unselected.

All Store data in these browser tests comes from synthetic HTTP fixtures.
The guard rejects external and unexpected API requests and non-GET requests.
The selected profile is local display state only. No installation, removal,
grant, account, backend or real system state is involved.

| View                        | Desktop light                                 | Desktop dark                                 | Compact light                                 | Compact dark                                 |
| --------------------------- | --------------------------------------------- | -------------------------------------------- | --------------------------------------------- | -------------------------------------------- |
| Unselected chooser          | [PNG](chooser-desktop-light.png)              | [PNG](chooser-desktop-dark.png)              | [PNG](chooser-compact-light.png)              | [PNG](chooser-compact-dark.png)              |
| Family — top                | [PNG](family-top-desktop-light.png)           | [PNG](family-top-desktop-dark.png)           | [PNG](family-top-compact-light.png)           | [PNG](family-top-compact-dark.png)           |
| Family — lower content      | [PNG](family-bottom-desktop-light.png)        | [PNG](family-bottom-desktop-dark.png)        | [PNG](family-bottom-compact-light.png)        | [PNG](family-bottom-compact-dark.png)        |
| Home Server — top           | [PNG](home-server-top-desktop-light.png)      | [PNG](home-server-top-desktop-dark.png)      | [PNG](home-server-top-compact-light.png)      | [PNG](home-server-top-compact-dark.png)      |
| Home Server — lower content | [PNG](home-server-bottom-desktop-light.png)   | [PNG](home-server-bottom-desktop-dark.png)   | [PNG](home-server-bottom-compact-light.png)   | [PNG](home-server-bottom-compact-dark.png)   |
| Returned search/filter      | [PNG](returned-desktop-light.png)             | [PNG](returned-desktop-dark.png)             | [PNG](returned-compact-light.png)             | [PNG](returned-compact-dark.png)             |
| Returned empty catalog      | [PNG](empty-catalog-return-desktop-light.png) | [PNG](empty-catalog-return-desktop-dark.png) | [PNG](empty-catalog-return-compact-light.png) | [PNG](empty-catalog-return-compact-dark.png) |

Desktop: 1440 × 900; compact: 390 × 844. There are 28 PNG in total.
Lower-content captures demonstrate scrolling to the last app card without
taking any action. Desktop may show the same content in both frames because
all cards already fit. These are visual evidence, not replacement strict
baselines for other workflows.

## Reproduction

With locked project dependencies and Chromium installed:

```sh
npm run build:shared
npm run check -w @usecloud/core-frontend
npm run visual:test -w @usecloud/core-frontend -- tests/store-profile-preview.spec.ts tests/store-recipes.spec.ts --project=compact --project=desktop --workers=2
```

The existing Storage frontend CI runs the same added spec beside the
existing storage and Recipes tests. For local evidence, the tests ran
against the built Core frontend using Vite preview on the same local
port and system Chromium. The original Storybook preview remains covered
by its existing dedicated browser regression.

## Limits

This does not determine which apps are currently available, installed or
appropriate for an actual server, nor what a real user may do. Installation
remains a separate workflow. The checked-in historical Store PNGs from
older tasks are not new evidence; no unrelated visual baselines were
changed. #81 remains independent; if it is accepted, reconcile its
first-app guidance with this new list button via ordinary branch
synchronization and repeat the relevant Store checks.
