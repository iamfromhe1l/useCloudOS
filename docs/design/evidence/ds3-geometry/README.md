# DS3 geometry foundation — actual browser proof

Source implementation: `1aed21149ad38105c3bbce1a8f6678a65d41473a` over
`682787bd418a010d95d2d39da79bfff7ce3dfdfd`. Later test/doc-only delta adds
compact 200% and the exact Files forced-colors diagnosis. All PNGs are actual
Chromium 156.0.8078.79 captures, no real storage/host data. This is synthetic
shared-slot geometry proof, not a proposed redesigned production application.

## Commands from repository root

```sh
npm run build -w @usecloud/theme
npm run build -w @usecloud/ui
npm run build -w @usecloud/app-sdk
npm test -w @usecloud/theme -- geometry.test.ts
npm test -w @usecloud/ui -- app-layout.test.tsx class-merge.test.ts primitives.test.tsx
npm run build:budget -w @usecloud/core-frontend
npm pack --dry-run --json --cache /workspace/scratch/npm-cache -w @usecloud/ui
npm pack --dry-run --json --cache /workspace/scratch/npm-cache -w @usecloud/theme
(cd packages/ui/test/geometry-fixture && ../../../../node_modules/.bin/vite build)
python -m http.server 4183 --bind 127.0.0.1 --directory /tmp/usecloud-app-layout-fixture
# In another terminal:
node packages/ui/test/geometry-browser.mjs /tmp/usecloud-geometry-evidence
```

Scope lint passed with zero warnings. The public AppLayout and semantic aliases
are included in package dry-run inventory (types, compiled CSS, theme tokens).
No publishing or installation. Core's existing budgets passed: JS 145.3/150 KiB,
CSS 14.2/40 KiB, locale fonts 73/150 KiB gzip. Targeted tests passed 11/11.

## Independent application

Actual compiled public UI, SDK v1 and theme CSS in a version-qualified Custom
Element, with its own Shadow root and React root: dark/light 1440x900 and
390x844; body-only, one sidebar on either side, both sidebars threshold;
RTL geometry and switch motion; 200% root text desktop and compact; forced
colors; accessible focus, scroll reachability, pinned footer at split sizes.
Computed panel 20px minus actual 8px inset = 12px inner, true pill and 44px
minimum control target. Old-host token fallback produced the same geometry.
Popover stays in the app's portal; remount creates one new app root and resets
app-owned state. No serious/critical axe violations in the tested app states.
The compact long sidebar intentionally stacks in DOM order, preserving access:
consumer may provide appropriate compact navigation rather than an exhaustive
list. Enlarged screenshots show deliberately scrolled content.

## Exact Files forced-colors finding

Read-only source archive of B2 checkpoint `dc09aeba918c3a08c655449cd82459e0b04488f6`
using its existing /e2e/fixture.html entry, current shared build from this branch,
only synthetic GET /root and /entries, loopback Vite (no actual API).
Run `FILES_GEOMETRY_FIXTURE_URL=http://127.0.0.1:4184
FILES_GEOMETRY_EVIDENCE=/tmp/files-forced.png node packages/ui/test/geometry-files-forced.mjs`
against that separately served fixture. Diagnostic temporarily removes only
the two new system color declarations in the isolated browser CSSOM: exact
original axe error returns, 1.51:1 #233100 on #000000, .border-primary.
Actual fixed button Upload files uses ButtonText/Face (#fff/#000 in this OS
scheme), zero axe violations. Reload restores the patch; no changes to Files.

NOT RUN: actual historical signed install/upgrade, external npm registry
publication, production package release, full integrated CI, Storybook build
and final consumer visual acceptance. No new dependency, host contract version,
theme generation/cache version or product consumer source changed in this branch.
