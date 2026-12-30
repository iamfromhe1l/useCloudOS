# Find file versions in Backup

Production Core and Backup bundles in local Chromium 156.0.8078.79, synthetic HTTP and reduced motion. These are review captures, not visual baselines. No live storage, server or protected bridge was used.

- Before at 3af61cd18e4d7bd522b2917ec7a0fa611842803f, Backup index.js SHA-256 `16425f555fc2701ed13cdb711a0e71d9db9587e6d0b6bfbbbe4dbbf285e55657`. Restore → autumn, aligned to Compare snapshots. Desktop and compact in both themes.
- After with the local version finder, Backup index.js SHA-256 `d134250ecda1e5ef738515f4387ca5fc13656ccddbecfcb8f02322bfe95d4204`. See `../nested-versions.pw.ts`. Choose shows the literal query and two selected dates. Versions shows the same path and size in both snapshots. No byte equality is inferred. Forced colors show keyboard focus after closing the spring copy editor.
- Both themes at 1440×900 (desktop), 768×1024 (medium), 390×844 (compact), 320×844 (small), 320×844 with root text at 200% (root) and 320×844 with actual Chromium page zoom at 200% (zoom, 160 CSS px wide and DPR 2). Screenshots show the current viewport of the scrolling app.

Verify with `sha256sum -c SHA256SUMS` in this folder.
