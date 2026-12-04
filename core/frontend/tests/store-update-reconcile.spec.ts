import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from './helpers'

for (const theme of ['light', 'dark'] as const) {
  test('reconciles a ready frontend rollback after reload in ' + theme, async ({ page }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)
    const old = parse(
      await readFile(
        new URL('../../../apps/containers/manifest/manifest.yaml', import.meta.url),
        'utf8',
      ),
    )
    old.metadata = {
      ...old.metadata,
      name: 'Frontend Fixture',
      version: '1.0.0',
      description: 'A synthetic frontend-only application.',
    }
    old.runtime = { type: 'native' }
    old.frontend = { type: 'web-component', entry: 'frontend/index.js', element: 'fixture-v1' }
    delete old.backend
    old.permissions = []
    const next = {
      ...old,
      metadata: { ...old.metadata, version: '2.0.0' },
      frontend: { ...old.frontend, element: 'fixture-v2' },
    }
    let attempt: string | null = null
    let submissions = 0
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
          systemApplications: [],
          applications: [
            {
              manifest: old,
              digest: 'old',
              updateSnapshot: 'prior-snapshot',
              grants: [],
              status: 'ready',
              trust: 'verified',
            },
          ],
        },
      }),
    )
    await page.route('**/api/v1/catalog', (route) =>
      route.fulfill({
        json: {
          source: 'local',
          applications: [{ manifest: next, digest: 'fixture-candidate', trust: 'verified' }],
        },
      }),
    )
    await page.route('**/api/v1/catalog/containers/update?*', async (route) => {
      submissions++
      const url = new URL(route.request().url())
      attempt = url.searchParams.get('attempt')
      expect(attempt).toMatch(/^[0-9a-f-]{36}$/)
      expect(url.searchParams.get('expectedSnapshot')).toBe('prior-snapshot')
      await route.abort('connectionreset')
    })
    await page.route('**/api/v1/apps/containers/update-attempt/*', (route) => {
      expect(new URL(route.request().url()).pathname.split('/').at(-1)).toBe(attempt)
      return route.fulfill({ json: { result: 'rolled_back' } })
    })

    await page.goto('/store')
    const update = page.getByRole('button', { name: 'Update', exact: true })
    const dialog = page.getByRole('dialog', { name: 'Update Frontend Fixture' })
    const confirm = dialog.getByRole('button', { name: 'Confirm and grant requested permissions' })
    const failure = dialog.getByText('The update outcome could not be confirmed.', { exact: false })
    await update.click()
    await confirm.click()
    await expect(failure).toBeVisible()
    expect(submissions).toBe(1)
    await page.reload()
    await update.click()
    await expect(failure).toBeVisible()
    await expect(confirm).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Check update outcome', exact: true }).click()
    await expect(dialog.getByText('Previous version restored', { exact: true })).toBeVisible()
    const review = dialog.getByRole('button', { name: 'Review current package' })
    await expect(review).toBeEnabled()
    expect(submissions).toBe(1)
    if (process.env.USECLOUD_UPDATES_EVIDENCE) {
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: resolve(
          process.env.USECLOUD_UPDATES_EVIDENCE,
          'frontend-rollback-' + info.project.name + '-' + theme + '.png',
        ),
        animations: 'disabled',
      })
    }
    await review.click()
    await expect(dialog.getByText('Review this package before confirming again.')).toBeVisible()
    await expect(confirm).toBeEnabled()
    expect(submissions).toBe(1)
  })
}
