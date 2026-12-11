import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, container, preparePage } from './helpers'
test.beforeEach(async ({ page }, info) => preparePage(page, info.title))
const long = 'very-long-unbroken-value-'.repeat(18)

async function mockLongSystemInfo(page: Page) {
  await page.route('**/api/v1/system/info', (route) =>
    route.fulfill({
      json: {
        hostname: long,
        os: { name: 'Debian GNU/Linux', version: '13' },
        kernel: { release: long, architecture: 'x86_64' },
        uptime_seconds: 1234,
      },
    }),
  )
}

test('very long system strings', async ({ page }) => {
  await mockLongSystemInfo(page)
  await page.goto('/')
  await page.getByText('Technical details', { exact: true }).click()
  await expect(page.getByText(long, { exact: true }).first()).toBeVisible()
  await assertShellGeometry(page)
  await expect(page).toHaveScreenshot('home-long-values.png', { fullPage: true })
})

async function openLongContainerList(page: Page) {
  await mockLongSystemInfo(page)
  await page.route('**/api/apps/containers/containers', (route) =>
    route.fulfill({
      json: { containers: [{ ...container, name: long, image: long, status: long }] },
    }),
  )
  await page.goto('/apps/containers')
  await expect(page.getByRole('heading', { level: 2, name: long }).first()).toBeVisible()
  await assertShellGeometry(page)
}

test('very long container strings visual inventory', async ({ page }) => {
  await openLongContainerList(page)
  await expect(page).toHaveScreenshot('containers-long-values.png')
})

test('very long container strings', async ({ page }) => {
  await openLongContainerList(page)
  await page.route('**/api/apps/containers/containers/container-123', (route) =>
    route.fulfill({
      json: {
        ...container,
        name: long,
        image: long,
        started_at: container.created_at,
        restart_count: 0,
        ports: [],
      },
    }),
  )
  await page.goto('/apps/containers/container-123')
  await expect(page.getByRole('heading', { level: 2, name: long }).first()).toBeVisible()
  await assertShellGeometry(page)
})

test('very long container strings keep row actions reachable', async ({ page }) => {
  await mockLongSystemInfo(page)
  await page.route('**/api/apps/containers/containers', (route) =>
    route.fulfill({
      json: { containers: [{ ...container, name: long, image: long, status: long }] },
    }),
  )
  await page.goto('/apps/containers')
  const row = page.locator('[data-container-id="container-123"]')
  await expect(row.getByRole('heading', { name: long, exact: true })).toBeVisible()
  const stop = row.getByRole('button', { name: 'Stop ' + long, exact: true })
  const more = row.getByRole('button', { name: 'More actions for ' + long, exact: true })
  const details = row.getByRole('link', { name: 'View details for ' + long, exact: true })
  await assertShellGeometry(page)

  // The long text must not push the row or controls outside the app window.
  const rowBox = await row.boundingBox()
  const windowBox = await page.locator('[data-app-window]').boundingBox()
  expect(rowBox).not.toBeNull()
  expect(windowBox).not.toBeNull()
  expect(rowBox!.x).toBeGreaterThanOrEqual(windowBox!.x)
  expect(rowBox!.x + rowBox!.width).toBeLessThanOrEqual(windowBox!.x + windowBox!.width)
  expect(await row.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await expect(stop).toBeEnabled()
  await stop.scrollIntoViewIfNeeded()
  await stop.focus()
  await expect(stop).toBeFocused()

  // The row is keyboard navigable and every control can be reached without
  // horizontal scrolling or clipping behind the shell's Dock.
  await page.keyboard.press('Tab')
  await expect(more).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(details).toBeFocused()
  for (const control of [stop, more, details]) {
    await control.scrollIntoViewIfNeeded()
    await expect(control).toBeInViewport({ ratio: 1 })
    const box = await control.boundingBox()
    const dockBox = (await page.locator('[data-dock]').count())
      ? await page.locator('[data-dock]').boundingBox()
      : null
    expect(Boolean(dockBox)).toBe((page.viewportSize()?.width ?? 1440) >= 600)
    const visibleWindow = await page.locator('[data-app-window]').boundingBox()
    expect(box).not.toBeNull()
    expect(visibleWindow).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(visibleWindow!.x)
    expect(box!.x + box!.width).toBeLessThanOrEqual(visibleWindow!.x + visibleWindow!.width)
    expect(box!.y).toBeGreaterThanOrEqual(visibleWindow!.y)
    expect(box!.y + box!.height).toBeLessThanOrEqual(
      dockBox?.y ?? visibleWindow!.y + visibleWindow!.height,
    )
    // Trial click checks pointer hit-testing, including any sticky overlay,
    // without actually activating the lifecycle operation.
    await control.click({ trial: true })
    expect((await row.boundingBox())!.x).toBe(rowBox!.x)
  }
})
