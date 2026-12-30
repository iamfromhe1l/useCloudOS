import './notification-review'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { registerEntryReflowTests } from './entry-reflow'
import { preparePage } from './helpers'
import { registerSystemBarReflowTests } from './system-bar-reflow'

registerSystemBarReflowTests()
registerEntryReflowTests()

const endpoints = ['system/info', 'apps', 'storage/filesystems', 'notifications'] as const

async function openCenter(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open control center' }).click()
  const dialog = page.getByRole('dialog', { name: 'Control Center' })
  await expect(dialog).toBeVisible()
  return dialog
}

async function checkA11y(page: Page) {
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
      ['serious', 'critical'].includes(v.impact ?? ''),
    ),
  ).toEqual([])
}

for (const theme of ['light', 'dark']) {
  test(`Control Center unknown and recovery ${theme}`, async ({ page }, info) => {
    await preparePage(page, theme)
    const recovered = new Map<string, Promise<void>>()
    for (const endpoint of endpoints) {
      await page.route('**/api/v1/' + endpoint, async (route) => {
        const gate = recovered.get(endpoint)
        if (gate) {
          await gate
          return route.fallback()
        }
        return route.fulfill({ status: 503, json: { error: { message: 'unavailable' } } })
      })
    }
    const dialog = await openCenter(page)
    await expect(dialog.getByText('Unknown', { exact: true })).toBeVisible()
    await expect(dialog.getByText('Application registry unavailable')).toBeVisible()
    await expect(dialog.getByText('System storage unavailable')).toBeVisible()
    await expect(dialog.getByText('Notifications unavailable.', { exact: true })).toBeVisible()
    await expect(dialog.getByText('Offline', { exact: true })).toHaveCount(0)
    await expect(dialog.getByText('0 installed', { exact: true })).toHaveCount(0)
    await expect(dialog.getByText('No recent system events', { exact: true })).toHaveCount(0)
    await checkA11y(page)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: info.outputPath('unavailable.png') })
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    )
    await dialog.getByRole('button', { name: 'Close control center' }).focus()
    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('button', { name: 'Retry system information' })).toBeFocused()
    const notificationRetry = dialog.getByRole('button', { name: 'Retry notifications' })
    await notificationRetry.scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath('unavailable-scrolled.png') })

    for (const [endpoint, label, success] of [
      ['system/info', 'Retry system information', 'Responding'],
      ['apps', 'Retry applications', '1 installed'],
      ['storage/filesystems', 'Retry system storage', '46 GB free · 28.0% used'],
      ['notifications', 'Retry notifications', 'No recent system events'],
    ] as const) {
      let release = () => {}
      recovered.set(
        endpoint,
        new Promise<void>((resolve) => {
          release = resolve
        }),
      )
      const button = dialog.getByRole('button', { name: label })
      await button.focus()
      await page.keyboard.press('Enter')
      try {
        await expect(button).toHaveAttribute('aria-disabled', 'true')
        await expect(button).toHaveText('Retrying…')
        await expect(button).toBeFocused()
      } finally {
        release()
      }
      await expect(dialog.getByText(success, { exact: true })).toBeVisible()
      await expect(button).toBeFocused()
    }
    await dialog.getByRole('button', { name: 'Close control center' }).focus()
    await checkA11y(page)
    await page.screenshot({ path: info.outputPath('known.png') })
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('button', { name: 'Open control center' })).toBeFocused()
  })

  test(`Control Center cached registry ${theme}`, async ({ page }, info) => {
    await preparePage(page, theme)
    await page.clock.install({ time: new Date('2026-10-14T20:43:00Z') })
    let fail = false
    await page.route('**/api/v1/apps', (route) =>
      fail
        ? route.fulfill({ status: 503, json: { error: { message: 'unavailable' } } })
        : route.fallback(),
    )
    const dialog = await openCenter(page)
    await expect(dialog.getByText('Responding', { exact: true })).toBeVisible()
    await expect(dialog.getByText('1 installed', { exact: true })).toBeVisible()
    const close = dialog.getByRole('button', { name: 'Close control center' })
    await close.focus()
    fail = true
    await page.clock.runFor(32_000)
    const registryIndicator = page.locator('[aria-label="System bar"] [role="img"]')
    await expect(dialog.getByText('Last known: 1 installed')).toBeVisible()
    await expect(registryIndicator).toHaveAttribute(
      'aria-label',
      'Installed applications unavailable',
    )
    await expect(registryIndicator.locator('[data-online]')).toHaveAttribute('data-online', 'false')
    await expect(dialog.getByText('Responding', { exact: true })).toBeVisible()
    await expect(close).toBeFocused()
    await checkA11y(page)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: info.outputPath('cached.png') })
    fail = false
    await page.clock.runFor(32_000)
    await expect(dialog.getByText('1 installed', { exact: true })).toBeVisible()
    await expect(registryIndicator).toHaveAttribute('aria-label', 'Installed applications: 1')
    await expect(registryIndicator.locator('[data-online]')).toHaveAttribute('data-online', 'true')
    await expect(close).toBeFocused()
  })
}
