# Local dependency preview

The synthetic Chromium journey opens the real Containers app from the
Core shell. It checks direct dependencies in a valid order, keyboard focus,
editing, a cycle, an unsupported condition, Clear, layout and axe. The
test observes requests after entering Compose preview and requires zero
Containers API requests or writes. No Engine, install or start is involved.

| Layout  | Dark                                 | Light                                 |
| ------- | ------------------------------------ | ------------------------------------- |
| Desktop | [PNG](dependencies-desktop-dark.png) | [PNG](dependencies-desktop-light.png) |
| Compact | [PNG](dependencies-compact-dark.png) | [PNG](dependencies-compact-light.png) |

With shared packages built, workspace dependencies and Playwright Chromium
available, run from the repository root.

```sh
npm run test -w @usecloud/containers
npm run build -w @usecloud/containers
cd apps/containers/frontend
USECLOUD_COMPOSE_EVIDENCE=/tmp/dependencies ../../../node_modules/.bin/playwright test -c acceptance/playwright.config.ts dependencies.pw
```

The browser journey is opt-in. The standard Containers unit suite also
exercises the parser, form reset and incomplete graph behavior.
