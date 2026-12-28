# Store → Recipes → Jellyfin → Check evidence

Before: 6bbccabe0dae5dffba14c4a4f19633af01a9e458 (#236 backend).
The four newly captured results matched [the existing PNGs](../jellyfin-store/checked/)
byte for byte. They are included by relative path in SHA256SUMS. Run
`sha256sum -c SHA256SUMS` in this directory. Original evidence and visual
regression baselines are unchanged.

After: this frontend change. All captures are complete Chromium viewports
on local Vite, desktop 1440×900 and compact 390×844, dark and light.
Synthetic administrator and HTTP fixtures only. No live candidate, registry,
service, build, publisher, signing, download or installation was involved.

- checked: confirmed offline metadata only. Project build is separate,
  on hold with 16 missing inputs in four groups. No completion percentage.
- sources: keyboard expansion of Build sources, scrolled to the disclosure.
  The source revisions and Dockerfile digest apply to the proposal.
  Technical details still covers the official image only.
- root200: CSS root text at 200%, scrolled to the project section.
- zoom200: separate temporary empty Chromium profiles. Native browser
  appearance zoom 200% before opening /store, project section in view.
  Check document and dialog widths, both disclosures and Escape focus return.

Run store-recipes.spec.ts with --grep Jellyfin on compact and desktop.
The browser observes one exact Accept profile per GET, no body or query,
no background request on expansion, plus legacy and rejected responses,
retry, denial, session changes, keyboard and serious/critical axe findings.
The build fixture is the JSON example from the [backend contract](../../../../core/backend/internal/platform/jellyfin.md#optional-build-review).
Local synthetic checks do not replace the protected HTTP bridge in CI.
