import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

for (const theme of ['light', 'dark']) {
  test(`Home everyday overview ${theme}`, async ({ page }) => {
    await preparePage(page, theme)
    await page.goto('/')
    const apps = page.getByRole('navigation', { name: 'Desktop applications' })
    const installed = apps.getByRole('link', { name: 'Containers' })
    await expect(installed).toBeVisible()
    await expect(page.getByText('Server responding', { exact: true })).toBeVisible()
    await expect(page.getByText('30 GB available', { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'System widgets' })).toBeHidden()
    const dock = await page.locator('[data-dock]').boundingBox()
    for (const element of [installed, page.getByText('30 GB available', { exact: true })]) {
      const box = await element.boundingBox()
      expect(box!.y + box!.height).toBeLessThan(dock!.y)
    }
    await assertShellGeometry(page)
    await page.evaluate(() => document.fonts.ready)
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.filter((violation) =>
        ['serious', 'critical'].includes(violation.impact ?? ''),
      ),
    ).toEqual([])
    await expect(page).toHaveScreenshot(`home-friendly-${theme}.png`)
    const details = page.getByText('Technical details', { exact: true })
    await details.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('region', { name: 'System widgets' })).toBeVisible()
    await expect(page.getByText('4 logical cores')).toBeVisible()
    await expect(page).toHaveScreenshot(`home-details-${theme}.png`)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('region', { name: 'System widgets' })).toBeHidden()
    await installed.click()
    await expect(page).toHaveURL(/\/apps\/containers$/)
  })
  test(`Home clean and unknown ${theme}`, async ({ page }) => {
    await preparePage(page, theme)
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
          applications: [],
          systemApplications: [
            {
              id: 'home',
              name: 'Home',
              route: '/',
              icon: 'home',
              colorRole: 'primary',
              desktop: false,
              dock: true,
            },
            {
              id: 'settings',
              name: 'Settings',
              route: '/settings',
              icon: 'settings',
              colorRole: 'secondary',
              desktop: true,
              dock: true,
            },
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
        },
      }),
    )
    await page.route('**/api/v1/storage/filesystems', (route) =>
      route.fulfill({ json: { filesystems: [] } }),
    )
    await page.goto('/')
    await expect(page.getByText('Data space unknown')).toBeVisible()
    const store = page.getByRole('link', { name: 'Explore the Store' })
    await expect(store).toBeVisible()
    await assertShellGeometry(page)
    await page.evaluate(() => document.fonts.ready)
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
        ['serious', 'critical'].includes(v.impact ?? ''),
      ),
    ).toEqual([])
    await expect(page).toHaveScreenshot(`home-clean-${theme}.png`)
    await store.click()
    await expect(page).toHaveURL(/\/store$/)
  })
  test(`Home unavailable ${theme}`, async ({ page }) => {
    await preparePage(page, theme)
    for (const endpoint of ['apps', 'system/info', 'storage/filesystems']) {
      await page.route('**/api/v1/' + endpoint, (route) =>
        route.fulfill({ status: 503, json: { error: { message: 'unavailable' } } }),
      )
    }
    await page.goto('/')
    await expect(page.getByText('Server status unavailable')).toBeVisible()
    await expect(page.getByText('Storage unavailable', { exact: true })).toBeVisible()
    await expect(page.getByText('Could not refresh your apps.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Explore the Store' })).toHaveCount(0)
    await assertShellGeometry(page)
    await page.evaluate(() => document.fonts.ready)
    expect(
      (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
        ['serious', 'critical'].includes(v.impact ?? ''),
      ),
    ).toEqual([])
    await expect(page).toHaveScreenshot(`home-unavailable-${theme}.png`)
  })
}
