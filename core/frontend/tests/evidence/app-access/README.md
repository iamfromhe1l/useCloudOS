# App access review

Chromium 156.0.8078.79 on a cloud runner, production Vite preview, synthetic HTTP only. Open Settings → Apps. The fixture uses a fixed clock, a shared read grant, an ungranted request and a blocked publisher with a saved grant. It includes two applications with the same display name.

- Before — base `debbe4e23e2d714bf41a1d43da14ea1ee729570c`, same fixture on entry, compact and desktop. Production index SHA-256 `7c96e4c35b9dd9096088cb65b72e06abe6a7ad04ffd77aa4f39ab8f8a4a941ba`.
- Initial review — source at `b3712c06bdba60907129a4466e224a00ed8758df`, `tests/app-access.spec.ts`. Production index SHA-256 `387f3fbd9bbc67573cad6daca1e488f903f1a37cb4194d3ae2fcd3ae5c044c1a`. Review shows the Storage filter, blocked shows keyboard focus on Manage, and manage shows the existing details disclosure in forced colors after Enter. Reduced motion throughout.
- Desktop 1440×900, medium 768×1024, compact 390×844 and small 320×844 in both themes. Root uses 200% text on 320×844. Zoom uses Chromium's 200% browser setting on 320×844, with 160 CSS pixels and device pixel ratio 2 verified separately.

Verify original PNG bytes here with `sha256sum -c SHA256SUMS`. These are review captures outside the visual baselines.

## Corrections

The original 40 captures and their manifest remain unchanged. Verify the additional images from inside `corrections` using `sha256sum -c SHA256SUMS`.

- The light root-text reproduction was captured after the write-only grant validation change, before the layout and focus changes. The word “Requested” occupied two DOM range rectangles.
- The remaining captures use the corrected production build, index SHA-256 `36483d374899f99dec116ed3ffa85ffb22b83df37ad7da31d70ff35c62300da6`. Both 320 text and browser zoom cases assert a single rectangle for “Requested”. The 403 and 503 views show focus on Apps, followed by keyboard navigation to App status.
- The write-only scenario shows the explicitly selected switch before revocation. The browser test accepts exactly one permission mutation with `granted: false` for shared write. Its registry and session are synthetic. Opening and refreshing the report check the same administrator before and after a registry read. Filters perform no reads.
