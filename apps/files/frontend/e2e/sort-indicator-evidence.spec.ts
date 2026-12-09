import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { mockApi } from './files-fixtures'

// Opt-in evidence capture: writes real Chromium PNGs to docs/design/evidence.
// Skipped in normal runs unless USECLOUD_FILES_EVIDENCE=1.
const evidenceEnabled = process.env.USECLOUD_FILES_EVIDENCE === '1'
const evidenceDir = fileURLToPath(
  new URL('../../../../docs/design/evidence/files-sort-indicators/', import.meta.url),
)

const variants = [
  { viewport: 'desktop', width: 1440, height: 900, theme: 'light' },
  { viewport: 'desktop', width: 1440, height: 900, theme: 'dark' },
  { viewport: 'compact', width: 390, height: 844, theme: 'light' },
  { viewport: 'compact', width: 390, height: 844, theme: 'dark' },
] as const

async function capture(page: import('@playwright/test').Page, name: string) {
  await mkdir(evidenceDir, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(evidenceDir, `${name}.png`), animations: 'disabled' })
}

async function runAxe(page: import('@playwright/test').Page) {
  const { violations } = await new AxeBuilder({ page })
    .include('usecloud-files-v0-4-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations).toEqual([])
}

test.describe('Files sort indicator and read-only empty state evidence', () => {
  test.skip(!evidenceEnabled, 'set USECLOUD_FILES_EVIDENCE=1 to capture evidence')

  for (const variant of variants) {
    test(`captures ${variant.viewport}-${variant.theme}`, async ({ page }) => {
      await page.setViewportSize({ width: variant.width, height: variant.height })
      await page.emulateMedia({ colorScheme: variant.theme })

      // Sort indicator: default sort marks the Name column as active. The
      // fixture models the backend directories-first ordering, so the captured
      // rows are the honest Name-ascending order (folders first, then A to Z).
      await mockApi(page)
      await page.goto(`/e2e/fixture.html?readonly=1&theme=${variant.theme}`)
      await expect(page.getByRole('list', { name: 'Files and folders' })).toBeVisible()
      await expect(page.getByText('Sorted by name, folders first, then A to Z')).toHaveCount(1)
      expect(
        await page
          .locator('ul[aria-label="Files and folders"] > li button[aria-pressed]')
          .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label'))),
      ).toEqual(['Projects', 'Image.svg', 'Notes.md', 'Shortcut.txt'])
      await capture(page, `sort-name-${variant.viewport}-${variant.theme}`)
      await runAxe(page)

      // Read-only empty folder: explains that files cannot be added.
      await page.unroute('**/api/apps/files/**')
      await page.route('**/api/apps/files/**', async (route) => {
        const url = new URL(route.request().url())
        if (route.request().method() !== 'GET') return route.fulfill({ status: 405 })
        if (url.pathname.endsWith('/root'))
          return route.fulfill({
            json: {
              name: 'Shared storage',
              writable: false,
              availableBytes: 2 ** 20,
              totalBytes: 2 ** 21,
              maxUploadBytes: 2 ** 20,
            },
          })
        if (url.pathname.endsWith('/entries'))
          return route.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } })
        return route.fulfill({ status: 404 })
      })
      await page.goto(`/e2e/fixture.html?readonly=1&theme=${variant.theme}`)
      await expect(page.getByText('No files here')).toBeVisible()
      await expect(
        page.getByText('Shared storage is read-only, so files cannot be added here.'),
      ).toBeVisible()
      await capture(page, `empty-readonly-${variant.viewport}-${variant.theme}`)
      await runAxe(page)
    })
  }
})
