# Store → Recipes → Explore projects → Jellyfin

Before: cf824f33856a1e09fb3c5c77f6be1a26cf6ea470 (#231). The integrated
base 3556d92fe16b809d3bdf8e48585012f0370aa422 has the identical Git tree
e1d25ba220799053bb80e0e29e13a3515f90e5dc. After: UI code in this change.
SHA256SUMS covers original Playwright screenshots, not acceptance baselines.

Local headless Chromium 156.0.8078.79, Vite and synthetic same-origin HTTP
interceptions. The local browser used /usr/bin/chromium and loopback Vite.
No real account, registry, image, network exposure, folder or runtime.
The fixture jellyfin-response.json reflects the public #231 snapshot fields.
It simulates a 200 response, not a live backend run or publisher verification.
A new reviewed upstream snapshot needs an explicit contract and fixture update.
An unexpected field or changed value fails closed.

- before and entry: open /store, activate Recipes and the Jellyfin summary
  by keyboard, bring the Source link into view. Desktop 1440×900 and compact
  390×844 in dark and light. No evidence request on expansion.
- checked: explicit GET, focus on title. Only metadata consistency is shown.
- technical: expanded exact evidence, scrolled to snapshot revision.
- error: a 503 after a successful check clears the previous result.
- root200: CSS root font size 200%, scrolled to the top of the dialog.
- zoom200: separate temporary Playwright persistent contexts on empty
  profiles. Select 200% in Chromium appearance settings before navigation.
  Measured innerWidth × innerHeight and DPR: 195×422 at 2 on compact,
  720×450 at 2 on desktop, document widths 195 and 720. Check dialog
  width with details collapsed and expanded and Escape focus return.
  The browser-specific launch wrapper was local only.

Run store-recipes.spec.ts with --grep Jellyfin and projects compact and
desktop. store-jellyfin.cases.ts exercises the Store entry, exact requests,
no writes, rejection of forged data, denial, role change and session refresh.
Axe checks serious and critical findings in the dialog states. The initial
inspection found tall repeated storage rows and redundant introductory copy.
The final layout pairs targets where space allows, reflows to one column
for enlarged text and keeps long exact values under Technical details.

## Grid and evidence-state review

Rechecked against parent f6ea4f3dccadd394fe624ee21a9b9c4511c408a3.
The dialog heading includes the response release only after validation.
Held requests, denial and 503 show Jellyfin alone. Playback is untested.
Card coordinates give two rows of two at 390 and 1440, and one column
on compact at both 200% root text and 200% browser zoom. Desktop keeps
two columns at both scales. The temporary zoom harness used the same
expectSetupGrid helper and Chromium settings procedure described above.

Compared all 28 PNGs byte for byte. Only the 16 changed captures were
replaced (checked, technical, error, desktop root200 and desktop zoom200).
The 12 unchanged captures are before, entry, compact root200 and compact
zoom200. At enlarged compact scale the grid falls below the initial view.
