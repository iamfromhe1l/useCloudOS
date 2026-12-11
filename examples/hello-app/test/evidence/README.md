# Hello DS3 accepted-foundation smoke

Source: starter `36f9d1b1b5efa88946f40d839c3c4ed7a95fafe9` normally merged with
accepted integration `a2323cb0cd216310b09039c47aa33b89f6a4353a` into source
`594dfcceab8b3dc1c7b42b37816c2e4e4279aff7`.

`npm run build:shared`, `npm run build -w @usecloud/example-hello`, and
`HELLO_SCREENSHOTS=<directory> node examples/hello-app/test/host-smoke.mjs`
passed on this exact source. Chromium 156.0.8078.79. Workspace Vite 8.3.4,
compiled entry 130.02 kB gzip, CSS 5.56 kB gzip. Actual independently built
manifest entry and stylesheet, root theme fallback and inherited --uc-* roles,
Shadow DOM portal, keyboard dismissal/focus, synthetic host navigation,
compact reflow and disconnect/reconnect. No Core runtime, no API grants or
host operations; system font in fixture, not actual Core font rendering.

- [Dark desktop, 1440×900](hello-dark.png)
- [Light compact with About popover, 390×844](hello-light-compact-popover.png)

The preceding independent tarball install/build against the baseline shared
packages passed with the normal npm resolver; see [diagnosis](../../README.md#verified-consumer-smoke-for-this-checkpoint).
It is not relabeled as the accepted-foundation tarball install. Final published
package versions, registry trust, official app install/update and full
integration acceptance are separate release gates.
