import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'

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

const listRoute = /\/api\/apps\/containers\/containers$/
async function mockDiscoveryBackend(page: Page) {
  await page.route(listRoute, async (route) => {
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ containers }),
    })
  })
}

async function captureDiscovery(page: Page, screenshot: string, focused?: Locator) {
  await page.evaluate(() => document.fonts.ready)
  await expect(page.locator('html')).toHaveAttribute('data-theme-seed', '#a7c957')
  // Capture the actual focused search before the accessibility audit,
  // after asserting it rather than restoring focus for a picture.
  if (focused) {
    await expect(focused).toBeFocused()
    await expect(page).toHaveScreenshot(screenshot, { fullPage: true, animations: 'disabled' })
  }
  const results = await new AxeBuilder({ page }).analyze()
  expect(
    results.violations.filter((violation) =>
      ['serious', 'critical'].includes(violation.impact ?? ''),
    ),
  ).toEqual([])
  if (!focused)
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

// A computed font-family alone does not prove Chromium used the web font.
test('containers discovery uses canonical shell and shadow fonts', async ({
  page,
  browser,
}, info) => {
  await openContainers(page)
  await expect(page.getByRole('heading', { name: 'web-frontend' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const environment = await page.evaluate(() => ({
    dpr: devicePixelRatio,
    locale: navigator.language,
    fonts: [...document.fonts]
      .filter((font) => font.status === 'loaded')
      .map((font) => ({ family: font.family, weight: font.weight })),
  }))
  expect(environment.dpr).toBe(1)
  expect(environment.fonts.map(({ family }) => family)).toEqual(
    expect.arrayContaining(['Roboto Flex Variable', 'JetBrains Mono Variable']),
  )

  // Chromium's CSS domain identifies the actual fonts used, including within
  // the app's open Shadow DOM. A platform fallback must not pass this check.
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
  const shadow = `document.querySelector('[data-app-host="containers"]').firstElementChild.shadowRoot`
  const nodes = [
    ["document.querySelector('h1')", 'Roboto Flex'],
    [shadow + ".querySelector('h2')", 'Roboto Flex'],
    [shadow + ".querySelector('input')", 'Roboto Flex'],
    [shadow + ".querySelector('article p')", 'JetBrains Mono'],
  ] as const
  const actualFonts = []
  for (const [expression, familyName] of nodes) {
    const { result } = await cdp.send('Runtime.evaluate', { expression })
    expect(result.objectId).toBeTruthy()
    const { nodeId } = await cdp.send('DOM.requestNode', { objectId: result.objectId! })
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    expect(fonts.length).toBeGreaterThan(0)
    expect(fonts.every((font) => font.isCustomFont && font.familyName === familyName)).toBe(true)
    actualFonts.push({ expression, fonts })
  }
  await info.attach('visual-environment', {
    body: JSON.stringify(
      {
        browser: browser.version(),
        platform: process.platform,
        arch: process.arch,
        ...environment,
        actualFonts,
      },
      null,
      2,
    ),
    contentType: 'application/json',
  })
})

for (const theme of ['dark', 'light'] as const) {
  const suffix = theme === 'light' ? '-light' : ''

  test('containers discovery default state ' + theme, async ({ page }) => {
    await openContainers(page)
    await expect(page.getByText('5 containers on Docker Engine')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'web-frontend' })).toBeVisible()
    await captureDiscovery(page, 'containers-discovery' + suffix + '.png')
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
    await expect(page.getByText('5 containers on Docker Engine')).toBeVisible()
    const search = page.getByRole('textbox', { name: 'Search containers by name or image' })
    await search.click()
    await search.fill('nonexisten')
    await expect(page.getByRole('heading', { name: 'No matches' })).toBeVisible()
    // Wait for the embedded route to be reflected in the shell before
    // checking focus: a delayed shell route update must not steal it.
    await expect(page).toHaveURL(/\/apps\/containers\/?\?query=nonexisten$/)
    // Filtering is not navigation: the user must be able to continue typing.
    await expect(search).toBeFocused()
    await page.keyboard.type('t')
    await expect(search).toHaveValue('nonexistent')
    await expect(page).toHaveURL(/\/apps\/containers\/?\?query=nonexistent$/)
    await captureDiscovery(page, 'containers-discovery-no-matches' + suffix + '.png', search)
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

  test('containers discovery background refresh error ' + theme, async ({ page }) => {
    // First load succeeds; the manual refresh fails; Retry recovers. The list and
    // the active filter must survive the failed refresh. Drop the default backend
    // route so this test controls every list response, including the refresh.
    await page.unroute(listRoute)
    let listCalls = 0
    await page.route(listRoute, async (route) => {
      listCalls += 1
      // The refresh (call 2) and its single automatic retry (call 3, QueryClient
      // retry: 1) both fail so the error state persists; the manual Retry (call 4)
      // then recovers.
      if (listCalls === 2 || listCalls === 3)
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'DOCKER_OPERATION_FAILED', message: 'refresh failed' },
          }),
        })
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ containers }),
      })
    })
    await openContainers(page)
    await expect(page.getByRole('heading', { name: 'web-frontend' })).toBeVisible()

    // Apply a filter so conditions are active when the refresh fails.
    await page.getByRole('radio', { name: 'Running', exact: true }).click()
    await expect(page.getByText('Showing 2 of 5 containers')).toBeVisible()

    await page.getByRole('button', { name: 'Refresh containers' }).click()
    await expect(page.getByRole('alert')).toContainText('Showing the last loaded container list.')
    // The list and the filter survive the failed refresh.
    await expect(page.getByRole('heading', { name: 'web-frontend' })).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Running', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await captureDiscovery(page, 'containers-discovery-refresh-error' + suffix + '.png')

    // Retry succeeds and clears the alert.
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'web-frontend' })).toBeVisible()
  })
}
