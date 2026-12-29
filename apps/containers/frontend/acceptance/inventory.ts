import { expect, type Locator, type Page, test } from '@playwright/test'

import { container, preparePage } from '../../../../core/frontend/tests/helpers'
import { createCapture } from './lifecycle'

export async function checkDensity(page: Page, compact: boolean) {
  await page.evaluate(() => document.fonts.ready)
  if (compact) {
    const rows = page.locator('[data-container-id]')
    for (const i of [0, 1, 2]) await expect(rows.nth(i)).toBeInViewport({ ratio: 1 })
    const filters = page
      .getByRole('radiogroup', { name: 'Container state filter' })
      .getByRole('radio')
    await expect(filters).toHaveCount(4)
    const tops = await filters.evaluateAll((nodes) =>
      nodes.map((n) => n.getBoundingClientRect().top),
    )
    expect(new Set(tops).size).toBe(1)
  }
}
export async function checkFilters(page: Page, inventory: Locator) {
  const disclosure = inventory.locator('summary')
  await disclosure.press('Enter')
  await inventory.getByRole('radio', { name: 'Stopped' }).click()
  await expect(inventory.getByRole('link')).toHaveCount(2)
  await expect(page.getByRole('heading', { name: 'example-container', exact: true })).toBeVisible()
  await disclosure.press('Enter')
  await expect(disclosure).toContainText('stopped')
  await inventory.getByRole('button', { name: 'Reset all' }).click()
  await expect(inventory.getByRole('link')).toHaveCount(6)
}
export async function checkWidths(workspace: Locator, controls: Locator, neighbor: Locator) {
  for (const [width, share] of [
    [1119, 0.17],
    [1121, 0.15],
  ]) {
    await workspace.evaluate((el, w) => {
      ;(el as HTMLElement).style.maxWidth = w + 'px'
    }, width)
    const firstShare = await controls.evaluate((el) => {
      const cols = getComputedStyle(el.closest('[data-profile]')!)
        .gridTemplateColumns.split(' ')
        .map(parseFloat)
      return cols[0] / cols.reduce((a, b) => a + b, 0)
    })
    expect(firstShare).toBeCloseTo(share, 2)
    await expect(neighbor).toBeFocused()
  }
}
test('restart reports one rejected request and retains the observed state', async ({
  page,
}, info) => {
  await preparePage(page, 'dark')
  const capture = createCapture(page, info.project.name, 'dark')
  let calls = 0
  let finish!: () => void
  const hold = new Promise<void>((resolve) => {
    finish = resolve
  })
  await page.route('**/api/apps/containers/containers/container-123/restart', async (route) => {
    expect(route.request().method()).toBe('POST')
    calls++
    await hold
    await route.fulfill({
      status: 503,
      json: { error: { code: 'DOCKER_UNAVAILABLE', message: 'Engine unavailable' } },
    })
  })
  await page.goto('/apps/containers/container-123')
  const more = page.getByRole('button', { name: 'More actions for example-container' })
  await more.press('Enter')
  await page.getByRole('menuitem', { name: 'Restart' }).press('Enter')
  await expect(page.getByText('Restart example-container?')).toBeVisible()
  await expect(page.getByText('People using this service may be disconnected.')).toBeVisible()
  expect(calls).toBe(0)
  await page.getByRole('button', { name: 'Confirm restart' }).press('Enter')
  try {
    await expect(more).toBeDisabled()
    await capture('restart-pending')
  } finally {
    finish()
  }
  await expect(page.getByRole('alert')).toContainText('Engine unavailable')
  await expect(page.getByRole('button', { name: 'Stop example-container' })).toBeEnabled()
  await capture('restart-failed')
  expect(calls).toBe(1)
})

test('inventory separates stale counts from an empty or unavailable engine', async ({
  page,
}, info) => {
  const theme = info.project.name === 'compact' ? 'dark' : 'light'
  await preparePage(page, theme)
  const capture = createCapture(page, info.project.name, theme)
  let mode: 'mixed' | 'empty' | 'down' = 'mixed'
  await page.route('**/api/apps/containers/containers', (route) => {
    expect(route.request().method()).toBe('GET')
    return mode === 'down'
      ? route.fulfill({
          status: 503,
          json: { error: { code: 'DOCKER_UNAVAILABLE', message: 'Unavailable' } },
        })
      : route.fulfill({
          json: {
            containers:
              mode === 'empty'
                ? []
                : [container, { ...container, id: 'u', name: 'scanner', state: '', status: '' }],
          },
        })
  })
  await page.goto('/apps/containers')
  const summary = page.getByRole('region', { name: 'Container states' })
  await expect(summary).toContainText('1 Other')
  await page.getByRole('radio', { name: 'Other' }).click()
  await expect(page.getByText('Unknown', { exact: true })).toBeVisible()
  await expect(summary).toContainText('1 Running')
  await capture('unknown')
  mode = 'down'
  await page.getByRole('button', { name: 'Refresh containers' }).click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Showing the last loaded list')
  await expect(summary).toHaveAttribute('data-saved', 'true')
  expect((await alert.boundingBox())!.y).toBeLessThan((await summary.boundingBox())!.y)
  await capture('stale')
  mode = 'empty'
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('heading', { name: 'No containers found' })).toBeVisible()
  await expect(summary).toHaveCount(0)
  await capture('empty')
  mode = 'down'
  await page.reload()
  await expect(alert).toContainText('Docker is unavailable')
  await expect(summary).toHaveCount(0)
  await capture('unavailable')
})

test('verbose status keeps controls in view and exposes complete values by keyboard', async ({
  page,
}) => {
  await preparePage(page, 'dark')
  const long = 'very-long-unbroken-value-'.repeat(18)
  const name = 'name-' + long
  const image = 'image-' + long
  const status = 'status-' + long
  await page.route('**/api/apps/containers/containers', (r) =>
    r.fulfill({ json: { containers: [{ ...container, name, image, status }] } }),
  )
  await page.goto('/apps/containers')
  const row = page.locator('[data-container-id="container-123"]')
  await expect(row.getByRole('heading', { name, exact: true })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect(row).toBeInViewport({ ratio: 1 })
  const stop = row.getByRole('button', { name: 'Stop ' + name, exact: true })
  await expect(stop).toBeInViewport({ ratio: 1 })
  const offset = () =>
    stop.evaluate(
      (e) => e.getBoundingClientRect().top - e.closest('article')!.getBoundingClientRect().top,
    )
  const top = await offset()
  const summary = row.locator('summary')
  await row.getByRole('link').press('Tab')
  await expect(summary).toBeFocused()
  await summary.press('Enter')
  await expect(summary).toBeFocused()
  await expect(row.locator('dd')).toHaveText([status, name, image])
  expect(await row.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
  expect(await offset()).toBeCloseTo(top, 1)
  await summary.press('Space')
  await expect(summary).toBeFocused()
  await expect(row.locator('dl')).toBeHidden()
})
