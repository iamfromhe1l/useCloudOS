# Settings → Storage → View devices

Real Chromium, synthetic HTTP and administrator session, reduced motion.
The [before](before/) files use the production UI at
`2b460185d877cb53fef395ce5486ae6537bdae82` with the new synthetic devices
and capture hook. Compare matching `stack-` files in [after](after/) at
the same disk-list scroll anchor. `layers-` centers the new section and
`layers200-` aligns its start at 200% root text. Desktop 1440×900 and
compact 390×844, each in dark and light.

After the initial comparison, compact review at 200% prompted shorter
warning copy and less row padding. Final review covers both themes and
viewports. No visual baseline changed. No physical disk acceptance.

Set USECLOUD_STORAGE_EVIDENCE to an output directory and run from core/frontend:

```sh
npx playwright test tests/storage-overview.spec.ts --project=desktop --project=compact -g 'Device inventory|Member sees capacity'
```
