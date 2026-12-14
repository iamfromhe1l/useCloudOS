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

## Follow-up for independent review 6336115389

The same mounted command bar is now sticky only when its measured footer
occupies at most one third of the actual scroll frame and leaves at least 18rem
for the list. Scroll clearance uses the measured footer height plus half a rem.
Without ResizeObserver the footer remains in flow.

The ordinary viewport captures above retain their original evidence provenance:
new actual light/dark compact and desktop captures were reviewed and showed the
same layout (only the now Name-sorted, 10-entry synthetic fixture differed).
No PNG or canonical baseline was replaced.

The follow-up browser test traverses applicable commands by Tab, Shift+Tab and
Tab back to Done, checking real focus, outline and hit testing. It also
checks the focused list rows on the way. The Family-enabled read-only fixture
switches from 390×844 to 390×520, then to 768×844 at 200% root text, and back;
the same selection element and selected file survive, and commands and areas
remain keyboard reachable. These are synthetic HTTP fixtures, not native ACL
or device qualification.

Follow-up results: 11/11 focused unit tests (including measured geometry);
real Chromium 6 passed, 2 intentional desktop skips for compact-only cases.
The commands above also apply, adding `use-sticky-selection --maxWorkers=1`
to Vitest and using `--workers=1` for the final Playwright run.
