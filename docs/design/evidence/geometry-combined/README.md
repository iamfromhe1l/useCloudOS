# DS3 geometry combined candidate

Merge-only candidate `bba2c810132aad6c3c7ca88d3579be91f7a5ea4a`:

- shell `e509a9277d0c09be52abf9c9d0bb6fc6b5640a17`;
- shared `5160d218ec47ab3e53d52e5a88a2623e6932c2a7`;
- consumers `7aa6e8e3bb664e9702d2758e691805b95b8581bd`.

Both ordinary merges were conflict-free. Diff equality confirmed shared source
against the exact shared parent, Files/Backup/Containers/Store/Settings against
the exact consumer parent, shell against the exact shell parent. All five use
public AppLayout, no local semantic shape token declarations. No backend,
manifest, version, permission, package manifest or lockfile changes.

`npm run build:shared`, builds of @usecloud/files, @usecloud/backup,
@usecloud/containers, and `npm run build:budget -w @usecloud/core-frontend`
PASS. Initial JS 145.8/150 KiB, CSS 15.0/40, fonts 73/150 gzip.
Existing `tests/ds3-shell.spec.ts` desktop dark Moss one case PASS on production
preview loopback using synthetic fixtures (Home → Control Center → Containers
→ session fixture). Chromium 156.0.8078.79.

**Visual/integration finding:** despite the existing test's toBeVisible assertion,
the initial Containers row has IntersectionObserver ratio 0. The Core app host
allocates 713px, but the Containers Custom Element and its React mount measure
224px; AppLayout body measures 131px with 280px content, clipping the row.
After explicit scroll the row is reachable. Both captures and exact measured
ancestor chain are included. Consumer height-chain and in-viewport acceptance
need B2 follow-up; this candidate does not claim final app acceptance.

## C compact title delta

Source `908f91457794acde0160e582c10d85276236a7c3`. Actual 390×844 at
200% root text shows complete single-line Containers in SystemBar and the window
heading, with a separate window-controls row. SystemBar text 28px, window
heading 38px, both untruncated. Real range rectangles all inside their elements,
no horizontal/vertical text overflow, no panel overlap, actions ≥44px, preserved
blur/reduced-transparency and keyboard focus. Existing one compact shell test
plus added text-range assertions PASS; final Core budget JS 145.9/150, CSS
15.2/40, fonts 73/150 KiB. No consumer source changes in this delta.

No actual signed install/update, full integrated acceptance, or final owner
visual approval. Exploratory generic Radix keyboard/modal issue prior baseline
not established; this bounded smoke did not investigate it.
