# Files mobile workflow evidence

Base: `410f340d8a13375ab3666fec34a8912362fbe6e3`.
Chromium, real Core Files entry point with synthetic HTTP fixtures; no real
storage, file writes, native phone, Debian or signed-install qualification.

Before: compact dark reproduction on a 20-entry folder failed boundary-focus
assertions for Back and Forward; Download ZIP was outside the viewport while
two top rows were selected. After: the same flow passes in compact and desktop,
light and dark. At 390×844 enlarged root text (200%, not native browser zoom),
read-only selection and return focus pass. Eight successive compact Tab steps
also check the actual hit target is not obscured by the sticky command bar.
The new spec runs in the existing integrated browser fixture gate.

Commands (after existing shared, Files and Core production builds):

```sh
npm run test -w @usecloud/files -- FileBrowser FileList folder-history
cd core/frontend
USECLOUD_CHROMIUM=/usr/bin/chromium ../../node_modules/.bin/playwright test \
  --config=playwright.family-space-integrated.config.ts files-mobile-workflow.spec.ts \
  --project=compact --project=desktop --workers=2 --reporter=list
```

Results: 10/10 targeted unit tests, 5 browser cases passed, one desktop-only skip
for the intentionally compact 200% case. Each ordinary browser case includes
axe serious/critical and shell geometry checks. The screenshots are evidence,
not canonical visual baselines.
