# Shared file integrity

Chromium 156.0.8078.79, Files Vite fixture, synthetic read-only Shared listing and HTTP responses. No real file, gateway or device was exercised. The digest is illustrative. These captures are review evidence only.

- Before — backend checkpoint `e860ed56c0708e155ee30313d4722cda70ea5d22`, unchanged Files UI. Open Notes.md → Actions → Details by keyboard, with Close focused.
- After — the accompanying frontend patch. Use `e2e/integrity.spec.ts` with dark and light at 1440×900 and 390×844. Check file, cancel or compare in memory. Error 200 is deliberately malformed JSON data containing an extra key. Error 409 represents a changed or unavailable file.
- Narrow — 320×844 in both themes with root text at 200% or actual Chromium 200% zoom (160 CSS px). The forced variants emulate forced colors. The digest is centered in a scrollable inspector. Reduced motion is enabled. The normal color runs include axe checks.

Verify from this directory with `sha256sum -c SHA256SUMS`.
