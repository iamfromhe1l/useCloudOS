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

## Independent npm consumer

The example's workspace build inherits TypeScript/Vite development tools from
its monorepo root. When copying it to a separate project, declare the same
compatible build-tool ranges as the source root `devDependencies`: `vite`,
`typescript`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `tailwindcss`,
`@types/react`, `@types/react-dom`. These are build tools, not a second React
runtime. Install the matching locally produced public package tarballs together
with the consumer's declared dependencies using the ordinary npm resolver and
an approved registry. `@usecloud/ui` and `@usecloud/app-sdk/react` use the
consumer's React/ReactDOM peer runtime; the application owns its bundled copy.

The repository's `scripts/check-npm-packages.mjs` is an **offline** distribution
check, so a fresh consumer requires cached registry metadata as well as package
tarballs. A lockfile-based offline workspace install alone does not populate
all registry packuments (version/peer metadata). If npm reports `react@undefined`
with `ERESOLVE`, verify the declared ranges and metadata availability before
changing any dependency. Do not use `--force`, `--legacy-peer-deps`, or relax
peer requirements to compensate for a cold offline cache. A normal approved
registry-backed install resolves metadata and creates a consumer lockfile;
keep that lockfile and the required package cache for later offline installs.

### Verified consumer smoke for this checkpoint

Node 24.22.3 / npm 11.19.1. The Hello manifest declares React and ReactDOM
`^19.3.0`; UI and SDK declare peers `^19.0.0` (SDK peers optional for its
framework-independent root). The locked workspace versions `19.3.1` satisfy
both. The prior offline distribution check reported `react@undefined`:
registry metadata for React and ReactDOM was absent (`npm view --offline`
returned `ENOTCACHED`), even though the React 19.3.1 tarball was cached.
The configured registry confirmed both exact versions are available.

One normal external install used the same existing package-check flow with
only its `--offline` switch removed in a temporary copy, and bounded fetch
retries/timeouts. It packed and inspected public theme/manifest/SDK/UI/tooling,
copied Hello outside the repository, added the existing root build-tool ranges,
installed the local tarballs and public dependencies without force/legacy
flags, then ran `tsc --noEmit && vite build`. npm selected React and ReactDOM
19.3.1 and explicitly accepted the UI peer range. Vite 8.4.2 produced
`dist/index.js` (129.50 kB gzip) and `dist/style.css` (5.24 kB gzip); semantic CSS
and external build checks passed. No Core source imports or changes to package
requirements. This is an independent build smoke, not npm publication,
installation into Core, or official app upgrade acceptance.
