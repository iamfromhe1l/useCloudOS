# Hello application template

Copyable frontend-only app using public @usecloud packages. It does not import
Core internals or depend on Core's React runtime. Build with `npm run build`,
copy `dist` under staging/frontend with manifest.yaml at staging root, then use
the package tooling described in [Build your first app](../../docs/apps/first-app.md).

The reference uses semantic theme inheritance and the shared DS3-compatible
`TonalSurface`, `PillButton`, `StatusChip`, `Icon` and `InfoRow`. It deliberately
owns only app content. The primary action requests host navigation to Settings;
About this example demonstrates a local Radix popover through `PortalProvider`,
with host theme and version shown only on request. The manifest requests no
permissions and declares no backend. No independent palette or shell styling.

The existing `0.1.0` package and `usecloud-hello-v0-1-0` element are development
identity only for this migration checkpoint; do not distribute replacement
bytes under an already-published version. Choose a new package/manifest/tag in
the accepted release step, following the [DS3 release checklist](../../docs/apps/ds3-release-checklist.md).

## Browser smoke without a running Core

From the monorepo root, with locked workspace dependencies installed:

```sh
npm run build:shared
npm run build -w @usecloud/example-hello
node examples/hello-app/test/host-smoke.mjs
```

The script loads the actual `manifest.yaml` entry and compiled CSS in a local
loopback fixture host, verifies dark/light semantic inheritance, requests only
synthetic navigation, opens/closes the popover inside the Shadow Root and
checks disconnected/reconnected rendering. No installed apps, real API,
filesystem operations or permissions are accessed. `HELLO_CHROMIUM` selects an
existing Chromium executable; optionally set `HELLO_SCREENSHOTS` to an output
folder. This is not real Core installation or host security acceptance.
