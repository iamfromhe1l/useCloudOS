import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'
import { registerDeveloperVisibilityTests } from './settings-developer-visibility'
import { registerPausedDeviceTests } from './settings-device-paused'
import { registerMigrationTests } from './settings-migration'

async function evidence(page: Page, project: string, theme: string, state: string) {
  await assertShellGeometry(page)
  const violations = (await new AxeBuilder({ page }).analyze()).violations
  expect(violations.filter((item) => ['serious', 'critical'].includes(item.impact ?? ''))).toEqual(
    [],
  )
  if (process.env.USECLOUD_SETTINGS_EVIDENCE) {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: resolve(
        process.env.USECLOUD_SETTINGS_EVIDENCE,
        project + '-' + theme + '-' + state + '.png',
      ),
      animations: 'disabled',
    })
  }
}

const sections = [
  'Appearance',
  'Apps',
  'Storage',
  'Account & trust',
  'Accessibility',
  'Device info',
  'About',
  'Network (later)',
]

for (const theme of ['light', 'dark']) {
  test(`Settings household hierarchy ${theme}`, async ({ page }, info) => {
    await preparePage(page, theme)
    await page.route('**/api/v1/sessions', (route) => {
      expect(route.request().method()).toBe('GET')
      return route.fulfill({
        json: {
          sessions: [
            {
              id: 'synthetic-session',
              current: true,
              createdAt: '2026-10-14T12:00:00Z',
              expiresAt: '2026-10-15T12:00:00Z',
              lastSeenAt: '2026-10-14T12:00:00Z',
            },
          ],
        },
      })
    })
    await page.route('**/api/v1/publishers', (route) => {
      expect(route.request().method()).toBe('GET')
      return route.fulfill({ json: { publishers: [] } })
    })
    await page.goto('/settings')
    const nav = page.getByRole('tablist', { name: 'Settings sections' })
    await expect(nav.getByRole('tab')).toHaveText(sections)
    await expect(nav.getByRole('tab', { name: 'Appearance', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(page.getByRole('button', { name: 'Choose image' })).toBeEnabled()
    await evidence(page, info.project.name, theme, 'appearance')
    const appearance = nav.getByRole('tab', { name: 'Appearance', exact: true })
    await appearance.focus()
    await page.keyboard.press(info.project.name === 'compact' ? 'ArrowRight' : 'ArrowDown')
    await expect(nav.getByRole('tab', { name: 'Apps', exact: true })).toBeFocused()
    await expect(page).toHaveURL(/section=apps$/)
    await nav.getByRole('tab', { name: 'Account & trust', exact: true }).click()
    await expect(page).toHaveURL(/section=users$/)
    await expect(page.getByRole('heading', { name: 'Account security' })).toBeVisible()
    const publisher = page.getByRole('region', { name: 'Application publisher trust' })
    await expect(publisher.getByRole('heading', { name: 'Publisher trust' })).toBeVisible()
    await expect(
      publisher.getByText(/Trusting a key allows its native and embedded code to run/),
    ).toBeVisible()
    await expect(publisher.getByRole('button', { name: 'Trust publisher key' })).toBeDisabled()
    await expect(page.getByText('Current session')).toBeVisible()
    await evidence(page, info.project.name, theme, 'account')
    const trustAction = publisher.getByRole('button', { name: 'Trust publisher key' })
    await trustAction.scrollIntoViewIfNeeded()
    await expect(trustAction).toBeInViewport({ ratio: 1 })
    await expect(trustAction).toBeDisabled()
    await evidence(page, info.project.name, theme, 'publisher')
    await nav.getByRole('tab', { name: 'Device info', exact: true }).click()
    await expect(page).toHaveURL(/section=system$/)
    await expect(page.getByRole('heading', { name: 'Device information' })).toBeVisible()
    await expect(page.getByText('usecloud-dev', { exact: true })).toBeVisible()
    await expect(page.getByText('Kernel', { exact: true })).toBeHidden()
    await evidence(page, info.project.name, theme, 'device')
    const details = page.getByRole('switch', { name: 'Developer mode' })
    await details.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Kernel', { exact: true })).toBeVisible()
    await expect(page.getByText('Architecture', { exact: true })).toBeVisible()
    await evidence(page, info.project.name, theme, 'device-details')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Kernel', { exact: true })).toBeHidden()
    await nav.getByRole('tab', { name: 'Network (later)', exact: true }).click()
    await expect(page).toHaveURL(/section=network$/)
    await expect(page.getByText('Coming later. This capability is not enabled yet.')).toBeVisible()
    await evidence(page, info.project.name, theme, 'network')
    await page.goBack()
    await expect(page).toHaveURL(/section=system$/)
    await expect(page.getByRole('heading', { name: 'Device information' })).toBeVisible()
    await page.goto('/settings?section=about')
    await expect(nav.getByRole('tab', { name: 'About', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    const tab = nav.getByRole('tab', { name: 'About', exact: true })
    const tabBox = await tab.boundingBox()
    const navBox = await nav.boundingBox()
    expect(tabBox!.x).toBeGreaterThanOrEqual(navBox!.x - 1)
    expect(tabBox!.x + tabBox!.width).toBeLessThanOrEqual(navBox!.x + navBox!.width + 1)
    await expect(page.getByRole('heading', { name: 'About useCloudOS' })).toBeVisible()
  })
}

const firstDevice = {
  hostname: 'family-cloud-fixture',
  os: { name: 'Debian GNU/Linux', version: '13' },
  kernel: { release: '6.12-synthetic-fixture', architecture: 'x86_64' },
  uptime_seconds: 123,
}

for (const theme of ['light', 'dark']) {
  test(`Device information availability and retry ${theme}`, async ({ page }, info) => {
    await preparePage(page, theme)
    let outcome: 'unavailable' | 'available' = 'unavailable'
    let device = firstDevice
    let requests = 0
    let pendingRead: Promise<void> | undefined
    await page.route('**/api/v1/system/info', async (route) => {
      expect(route.request().method()).toBe('GET')
      requests++
      await pendingRead
      if (outcome === 'unavailable') {
        return route.fulfill({ status: 503, json: { error: { message: 'Fixture unavailable' } } })
      }
      return route.fulfill({ json: device })
    })
    await page.goto('/settings?section=system')
    const pane = page.getByRole('tabpanel')
    await expect(pane.getByRole('heading', { name: 'Device information' })).toBeVisible()
    await expect(pane.getByText('Device information unavailable')).toBeVisible()
    await expect(pane.getByRole('switch', { name: 'Developer mode' })).toHaveCount(0)
    await evidence(page, info.project.name, theme, 'device-unavailable')

    outcome = 'available'
    let releaseRead!: () => void
    pendingRead = new Promise<void>((resolve) => {
      releaseRead = resolve
    })
    const previousRequests = requests
    const retry = pane.getByRole('button', { name: 'Retry', exact: true })
    await retry.focus()
    await page.keyboard.press('Enter')
    const reading = pane.getByRole('button', { name: 'Reading…', exact: true })
    try {
      await expect(reading).toBeFocused()
      await expect(reading).toHaveAttribute('aria-disabled', 'true')
      await expect(pane.getByText('Reading device information…')).toBeVisible()
      await expect.poll(() => requests).toBe(previousRequests + 1)
      await page.keyboard.press('Enter')
      expect(requests).toBe(previousRequests + 1)
      await evidence(page, info.project.name, theme, 'device-reading')
    } finally {
      releaseRead()
      pendingRead = undefined
    }
    const refresh = pane.getByRole('button', { name: 'Refresh', exact: true })
    await expect(refresh).toBeFocused()
    await expect(pane.getByText(firstDevice.hostname)).toBeVisible()
    await expect(pane.getByText('Kernel', { exact: true })).toBeHidden()
    await evidence(page, info.project.name, theme, 'device-available')

    const details = pane.getByRole('switch', { name: 'Developer mode' })
    await details.focus()
    await page.keyboard.press('Enter')
    await expect(pane.getByText(firstDevice.kernel.release)).toBeVisible()
    await evidence(page, info.project.name, theme, 'device-expanded')
    outcome = 'unavailable'
    pendingRead = new Promise<void>((resolve) => {
      releaseRead = resolve
    })
    await refresh.focus()
    await page.keyboard.press('Enter')
    try {
      await expect(
        pane.getByText('Checking current device information. Showing last known details.'),
      ).toBeVisible()
      await expect(pane.getByText(firstDevice.hostname)).toBeVisible()
      await expect(pane.getByText(firstDevice.kernel.release)).toBeVisible()
      await expect(reading).toBeFocused()
      await evidence(page, info.project.name, theme, 'device-reading-cached')
    } finally {
      releaseRead()
      pendingRead = undefined
    }
    await expect(pane.getByText('Could not refresh device information')).toBeVisible()
    await expect(
      pane.getByText('Showing last known details. Current values could not be confirmed.'),
    ).toBeVisible()
    await expect(pane.getByText(firstDevice.hostname)).toBeVisible()
    await expect(pane.getByText(firstDevice.kernel.release)).toBeVisible()
    await expect(retry).toBeFocused()
    await evidence(page, info.project.name, theme, 'device-stale')

    outcome = 'available'
    device = {
      ...firstDevice,
      hostname: 'family-cloud-recovered-fixture',
      kernel: { ...firstDevice.kernel, release: '6.13-synthetic-fixture' },
    }
    await page.keyboard.press('Enter')
    await expect(pane.getByText(device.hostname)).toBeVisible()
    await expect(pane.getByText(device.kernel.release)).toBeVisible()
    await expect(pane.getByText('Could not refresh device information')).toHaveCount(0)
    await expect(refresh).toBeFocused()
    await evidence(page, info.project.name, theme, 'device-recovered')
  })
}

registerPausedDeviceTests(evidence)

registerDeveloperVisibilityTests(evidence)

registerMigrationTests(evidence)

test('appearance previews reflect the selected mode and generated palette', async ({ page }) => {
  await preparePage(page, 'dark')
  await page.goto('/settings')
  const choices = page.getByRole('radio', { name: /^(Light|Dark|System)$/ })
  await expect(choices).toHaveCount(3)
  const light = page.getByRole('radio', { name: 'Light', exact: true })
  const dark = page.getByRole('radio', { name: 'Dark', exact: true })
  await expect(dark).toBeChecked()
  const lightPalette = light.locator('[data-preview-palette="light"]')
  const darkPalette = dark.locator('[data-preview-palette="dark"]')
  await expect(lightPalette).toBeVisible()
  await expect(darkPalette).toBeVisible()
  const read = (locator: typeof lightPalette) =>
    locator.evaluate((element) => getComputedStyle(element).getPropertyValue('--uc-surface'))
  expect(await read(lightPalette)).not.toBe(await read(darkPalette))
  await dark.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(light).toBeFocused()
  await page.keyboard.press('Space')
  await expect(light).toBeChecked()
  await expect(dark).not.toBeChecked()
  const previous = await read(lightPalette)
  await page.getByRole('radio', { name: 'Blue', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme-seed', '#6b9ee5')
  await expect.poll(() => read(lightPalette)).not.toBe(previous)
  await assertShellGeometry(page)
})
