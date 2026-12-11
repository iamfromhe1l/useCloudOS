import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

import { container, preparePage } from '../../../../core/frontend/tests/helpers'

for (const theme of ['light', 'dark']) {
  test('container workspace in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    const services = [
      container,
      ...['family-media', 'file-index', 'photo-worker', 'cache', 'archive'].map((name, index) => ({
        ...container,
        id: name,
        name,
        image: name + ':1.0',
        state: index % 2 ? 'exited' : 'running',
        status: index % 2 ? 'Exited' : 'Up 2 hours',
      })),
    ]
    await page.route('**/api/apps/containers/containers', (route) =>
      route.fulfill({ json: { containers: services } }),
    )
    await page.route('**/api/apps/containers/containers/family-media', (route) =>
      route.fulfill({
        json: { ...services[1], started_at: container.created_at, restart_count: 1, ports: [] },
      }),
    )
    const capture = async (name: string) => {
      const output = process.env.CONTAINERS_BROWSER_EVIDENCE
      if (!output) return
      await mkdir(output, { recursive: true })
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: join(output, info.project.name + '-' + theme + '-' + name + '.png'),
      })
    }
    await page.goto('/apps/containers')
    await expect(page.getByRole('region', { name: 'Container states' })).toContainText('4 Running')
    await capture('inventory')
    await page.getByRole('link', { name: 'View details for example-container' }).click()
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
    await page.getByText('Technical details', { exact: true }).click()
    await expect(page.getByText('container-123', { exact: true })).toBeVisible()
    const inventory = page.getByRole('navigation', { name: 'Container inventory' })
    if (info.project.name === 'desktop') {
      const sidebarSearch = inventory.getByRole('textbox', {
        name: 'Search containers by name or image',
      })
      await sidebarSearch.fill('family')
      await expect(inventory.getByRole('link')).toHaveCount(1)
      await expect(
        page.getByRole('heading', { name: 'example-container', exact: true }),
      ).toBeVisible()
      await inventory.getByRole('button', { name: 'Reset all' }).click()
      await expect(sidebarSearch).toBeFocused()
      await expect(inventory.getByRole('link')).toHaveCount(6)
      await expect(page.getByRole('region', { name: 'Container stats' })).toBeVisible()
    } else await expect(inventory).toHaveCount(0)
    await capture('details')
    if (info.project.name === 'desktop') {
      await inventory.getByRole('link', { name: /family-media/ }).press('Enter')
      await expect(page).toHaveURL(/family-media$/)
      await page.goBack()
      await expect(inventory.locator('a[aria-current=page]')).toContainText('example-container')
      await page.goForward()
      await expect(inventory.locator('a[aria-current=page]')).toContainText('family-media')
      await page.goBack()
      await expect(
        page.getByRole('heading', { name: 'example-container', exact: true }),
      ).toBeVisible()
    }
    await page.getByRole('tab', { name: 'Overview' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: 'Stats' })).toBeFocused()
    await expect(page.getByRole('region', { name: 'Container stats' })).toBeVisible()
    await capture('stats')
    await page.keyboard.press('End')
    await expect(page.getByRole('region', { name: 'Container logs' })).toBeVisible()
    await page.getByRole('link', { name: 'Back to containers' }).click()
    await expect(page.getByRole('region', { name: 'Container states' })).toBeVisible()
    const search = page.getByRole('textbox', { name: 'Search containers by name or image' })
    await search.fill('missing')
    await expect(page.getByRole('heading', { name: 'No matches' })).toBeVisible()
    await capture('no-matches')
    await page.getByRole('button', { name: 'Reset all' }).click()
    await expect(search).toBeFocused()
    await expect(page.getByRole('heading', { name: 'example-container' })).toBeVisible()
  })
}
