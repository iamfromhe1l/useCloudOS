import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

const containers = [
  {
    id: 'web-01',
    name: 'web-frontend',
    image: 'nginx:1.27',
    state: 'running',
    status: 'Up 3 hours',
    created_at: '2026-10-06T12:00:00Z',
  },
  {
    id: 'api-02',
    name: 'api-backend',
    image: 'node:22-alpine',
    state: 'running',
    status: 'Up 3 hours',
    created_at: '2026-10-06T12:01:00Z',
  },
  {
    id: 'db-03',
    name: 'postgres-db',
    image: 'postgres:17',
    state: 'exited',
    status: 'Exited (0) 2 hours ago',
    created_at: '2026-10-06T12:02:00Z',
  },
  {
    id: 'cache-04',
    name: 'redis-cache',
    image: 'redis:7',
    state: 'paused',
    status: 'Paused 1 hour ago',
    created_at: '2026-10-06T12:03:00Z',
  },
  {
    id: 'worker-05',
    name: 'worker-queue',
    image: 'python:3.13-slim',
    state: 'restarting',
    status: 'Restarting 5 minutes ago',
    created_at: '2026-10-06T12:04:00Z',
  },
]

async function mockDiscoveryBackend(page: Page) {
  await page.route(/\/api\/apps\/containers\/containers$/, async (route) => {
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ containers }),
    })
  })
}

async function captureDiscovery(page: Page, screenshot: string) {
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('html')).toHaveAttribute('data-theme-seed', '#a7c957')
  const results = await new AxeBuilder({ page }).analyze()
  expect(
    results.violations.filter((violation) =>
      ['serious', 'critical'].includes(violation.impact ?? ''),
    ),
  ).toEqual([])
  await expect(page).toHaveScreenshot(screenshot, { fullPage: true, animations: 'disabled' })
}

async function openContainers(page: Page) {
  await page.goto('/apps/containers')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

test.beforeEach(async ({ page }, info) => {
  await preparePage(page, info.title)
  await mockDiscoveryBackend(page)
})

for (const theme of ['dark', 'light'] as const) {
  const suffix = theme === 'light' ? '-light' : ''

  test('containers discovery default state ' + theme, async ({ page }) => {
    await openContainers(page)
    await captureDiscovery(page, 'containers-discovery' + suffix + '.png')
    await expect(page.getByText('5 containers on Docker Engine')).toBeVisible()
  })

  test('containers discovery filtered and sorted ' + theme, async ({ page }) => {
    await openContainers(page)
    await page.getByRole('radio', { name: 'Running', exact: true }).click()
    await page.getByRole('radio', { name: 'Name', exact: true }).click()
    await captureDiscovery(page, 'containers-discovery-filtered' + suffix + '.png')
    await expect(page.getByText('Showing 2 of 5 containers')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'api-backend' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'web-frontend' })).toBeVisible()
  })

  test('containers discovery no matches ' + theme, async ({ page }) => {
    await openContainers(page)
    await page
      .getByRole('textbox', { name: 'Search containers by name or image' })
      .fill('nonexistent')
    await captureDiscovery(page, 'containers-discovery-no-matches' + suffix + '.png')
    await expect(page.getByRole('heading', { name: 'No matches' })).toBeVisible()
  })

  test('containers discovery empty list ' + theme, async ({ page }) => {
    await page.route(/\/api\/apps\/containers\/containers$/, async (route) => {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ containers: [] }),
      })
    })
    await openContainers(page)
    await captureDiscovery(page, 'containers-discovery-empty' + suffix + '.png')
    await expect(page.getByRole('heading', { name: 'No containers found' })).toBeVisible()
  })
}
