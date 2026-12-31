import { expect, type Locator, type Page } from '@playwright/test'

type CatalogMode = 'full' | 'failed' | 'without-files'

export async function mockPlanCatalog(
  page: Page,
  candidates: { manifest: { permissions: string[] }; digest: string; trust: string }[],
) {
  const installed = candidates[0]!
  await page.route('**/api/v1/apps', (route) =>
    route.fulfill({
      json: {
        systemApplications: ['home', 'settings', 'store'].map((id, i) => ({
          id,
          name: id[0]!.toUpperCase() + id.slice(1),
          route: i ? '/' + id : '/',
          icon: id === 'store' ? 'apps' : id,
          colorRole: ['primary', 'secondary', 'tertiary'][i],
          desktop: i !== 0,
          dock: true,
        })),
        applications: [
          {
            manifest: installed.manifest,
            digest: installed.digest,
            trust: installed.trust,
            status: 'running',
            grants: installed.manifest.permissions,
            updateSnapshot: 'd'.repeat(64),
            installedAt: '2026-10-14T00:00:00Z',
            updatedAt: '2026-10-14T00:00:00Z',
          },
        ],
      },
    }),
  )
  let catalogMode: CatalogMode = 'full'
  await page.route('**/api/v1/catalog', (route) =>
    catalogMode === 'failed'
      ? route.fulfill({
          status: 503,
          json: { error: { message: 'Synthetic catalog unavailable' } },
        })
      : route.fulfill({
          json: {
            applications: catalogMode === 'without-files' ? candidates.slice(0, 1) : candidates,
            source: 'local',
          },
        }),
  )
  return (mode: CatalogMode) => {
    catalogMode = mode
  }
}

export async function checkPlanCatalogRecovery(
  page: Page,
  preview: Locator,
  setMode: (mode: CatalogMode) => void,
  capture: (name: string) => Promise<void>,
) {
  const reviewFiles = preview.getByRole('button', { name: 'Review Files in Store' })
  await page.keyboard.press('Shift+Tab')
  await expect(reviewFiles).toBeFocused()
  setMode('failed')
  await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  const filesGroup = preview.getByRole('group', { name: 'Files', exact: true })
  await expect(filesGroup.getByText('Catalog availability unknown.')).toBeVisible()
  await expect(preview.getByRole('button', { name: 'Refresh catalog' })).toBeEnabled()
  await expect(reviewFiles).toBeFocused()
  await expect(reviewFiles).toBeDisabled()
  await page.keyboard.press('Enter')
  await expect(preview).toBeVisible()
  setMode('without-files')
  await page.clock.setFixedTime(new Date('2026-10-14T20:43:20Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(filesGroup.getByText('Not offered in the current catalog.')).toBeVisible()
  await expect(reviewFiles).toHaveCount(0)
  const heading = preview.getByRole('heading', { name: 'Review your setup plan' })
  await expect(heading).toBeFocused()
  await capture('catalog-recovered-without-files')
  await page.keyboard.press('Tab')
  await expect(preview.getByRole('button', { name: 'Edit choices' })).toBeFocused()
  setMode('full')
  await page.clock.setFixedTime(new Date('2026-10-14T20:43:30Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(reviewFiles).toBeEnabled()
  await expect(preview.getByRole('button', { name: 'Edit choices' })).toBeFocused()
}
