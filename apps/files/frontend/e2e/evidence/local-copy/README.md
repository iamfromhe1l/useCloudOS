# Local copy comparison in Files

Chromium screenshots from synthetic Vite fixtures in Shared storage → Notes.md → Entry details → Check file. Verify with `sha256sum -c SHA256SUMS` in this directory.

- At 320, 768 and 1440 CSS px, both themes, before shows manual digest matching on 436b8a2d53875edea05d43ba264313974aaf123c. After shows the same flow with the local comparison available. Equal and different show the local result, scrolled to the controls.
- At 320 px, root doubles the root font size. Zoom uses 200% browser zoom (160 CSS px). Selected precedes explicit comparison, match follows it, and forced shows the result with forced colors.
- The separate protected integrity bridge uses the built app, synthetic accounts and actual gateway and Files handlers. Local actions add no network requests. Screenshots here use browser fixtures.

One local file up to 128 MiB is read into memory. A match describes size and SHA-256 at check time. Cancellation suppresses late results. A running WebCrypto digest retains its slot until it settles.
