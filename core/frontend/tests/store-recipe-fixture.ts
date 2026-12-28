import { readFile } from 'node:fs/promises'

import type { Page } from '@playwright/test'
import { parse } from 'yaml'

export async function recipeFixture(page: Page) {
  const files = parse(
    await readFile(new URL('../../../apps/files/manifest/manifest.yaml', import.meta.url), 'utf8'),
  )
  const backup = parse(
    await readFile(new URL('../../../apps/backup/manifest/manifest.yaml', import.meta.url), 'utf8'),
  )
  const candidate = { manifest: files, digest: 'test-files', trust: 'unsigned' }
  const state = { catalogDown: false, registryDown: false, both: false }
  await page.route('**/api/v1/catalog', (route) =>
    state.catalogDown
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: {
            source: 'local',
            applications: [
              candidate,
              ...(state.both
                ? [{ manifest: backup, digest: 'test-backup', trust: 'unsigned' }]
                : []),
            ],
          },
        }),
  )
  await page.route('**/api/v1/apps', (route) =>
    state.registryDown
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({
          json: {
            systemApplications: [
              {
                id: 'store',
                name: 'Store',
                route: '/store',
                icon: 'apps',
                colorRole: 'tertiary',
                desktop: true,
                dock: true,
              },
            ],
            applications: [
              {
                ...candidate,
                manifest: { ...files, metadata: { ...files.metadata, version: '0.6.0' } },
                grants: [],
                status: 'stopped',
              },
            ],
          },
        }),
  )
  return state
}
