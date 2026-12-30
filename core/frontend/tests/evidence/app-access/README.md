# App access review

Chromium 156.0.8078.79 on a cloud runner, production Vite preview, synthetic HTTP only. Open Settings → Apps. The fixture uses a fixed clock, a shared read grant, an ungranted request and a blocked publisher with a saved grant. It includes two applications with the same display name.

- Before — base `debbe4e23e2d714bf41a1d43da14ea1ee729570c`, same fixture on entry, compact and desktop. Production index SHA-256 `7c96e4c35b9dd9096088cb65b72e06abe6a7ad04ffd77aa4f39ab8f8a4a941ba`.
- After — source in this commit, `tests/app-access.spec.ts`. Production index SHA-256 `387f3fbd9bbc67573cad6daca1e488f903f1a37cb4194d3ae2fcd3ae5c044c1a`. Review shows the Storage filter, blocked shows keyboard focus on Manage, and manage shows the existing details disclosure in forced colors after Enter. Reduced motion throughout.
- Desktop 1440×900, medium 768×1024, compact 390×844 and small 320×844 in both themes. Root uses 200% text on 320×844. Zoom uses Chromium's 200% browser setting on 320×844, with 160 CSS pixels and device pixel ratio 2 verified separately.

Verify original PNG bytes here with `sha256sum -c SHA256SUMS`. These are review captures outside the visual baselines.
