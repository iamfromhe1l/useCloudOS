# Store · Syncthing review v2

Store → Recipes → Syncthing → Check evidence. Chromium 156.0.8078.79, synthetic administrator, same-origin HTTP fixtures on the local Vite frontend. No registry access, statement download, installation, pairing or transfer.

- **before** uses main `764a49ceb9caa39d3e24e4d90d8d881002ad23bb` with the original unread statement fixture.
- **after** uses this checkpoint with the exact `syncthing-review-v2` profile. The historical extract only supports a partial match. No live verification or publisher authentication is claimed.
- **technical** opens the details with Enter. **error** follows a 503 on Check again. The result must clear before Retry. Escape restores the trigger.
- **root200** sets the root font to 200%. **zoom200** instead uses an isolated browser profile and selects 200% in Chromium appearance settings before visiting Store. The local zoom harness checked DPR 2, document and dialog overflow, disclosure and Escape focus. The physical 390×844 and 1440×900 viewports measured 195×422 and 720×450 CSS pixels. Both captures scroll to Storage layout.

Run the normal and root-font cases in core/frontend with `npm run visual:test -- tests/store-recipes.spec.ts -g Syncthing --project compact --project desktop`. The zoom harness was local only. Full dark/light viewport PNGs are listed in SHA256SUMS. These are review evidence, outside the canonical baseline set.

Integration pending: the protected browser bridge must request the v2 profile and update its exact response and UI assertions alongside the backend. Keep the unprofiled response covered separately. The legacy response is invalid for the v2 client.
