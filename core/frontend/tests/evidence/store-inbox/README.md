# Store · Installed · Check versions

Chromium 156 on localhost against Vite production output with synthetic HTTP
responses from store-inbox-fixture.ts. No packages were installed or updated.
These captures document the feature and are separate from visual baselines.

- Before uses d0322f0e6f778d4f0e5ed73ca3b14a350671e224 at Installed.
  SHA-256 of dist/index.html is `60ed3727d796b31c19f98402cbc92b66dd8a0ef5b1af25ad22c60ba4f4a10f4d`.
- After uses the source in this commit. SHA-256 of dist/index.html is
  `89bf02dc679832a80720527e18e463e0ba584595044e2339bf6716be07781aaf`.
  Run store-inbox.spec.ts against the preview server for compact, medium and desktop.
  Newer shows the two higher versions. All includes lower, same precedence and
  blocked examples. Review shows keyboard focus after searching for Photos.
  Forced shows the return from permission comparison in forced colors.

Light and dark themes cover 390×844 compact, 768×1024 medium, 1440×900 desktop
and 320×844 small. Root uses 320 with 200% root font size. Zoom uses 320 with
Chromium zoom set to 200% (160 CSS px, DPR 2). Reduced motion is enabled.
The automated axe check runs before forced colors. Verify with
`sha256sum -c SHA256SUMS` in this directory.
