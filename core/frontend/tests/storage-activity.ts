import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'
import { devices } from './storage-inventory'
export function registerActivityTest(
  theme: 'dark' | 'light',
  accessible: (page: Page) => Promise<void>,
  capture: (page: Page, state: string, project: string, theme: string) => Promise<void>,
) {
  test('Device activity in ' + theme, async ({ page }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)
    let calls = 0
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/api/v1/storage/devices', (route) =>
      route.fulfill({ json: { devices, partial: false, truncated: false } }),
    )
    await page.route('**/api/v1/storage/activity', async (route) => {
      expect(route.request().method()).toBe('GET')
      calls++
      if (calls === 1) await pending
      if (calls > 1)
        return route.fulfill({ status: calls === 2 ? 503 : theme === 'dark' ? 403 : 401, json: {} })
      return route.fulfill({
        json: {
          devices: devices.map(({ name }, i) => ({
            name,
            rate: i === 3 ? null : { milliseconds: 1001 + i, read_bps: i * 4096, write_bps: 1024 },
          })),
        },
      })
    })
    await page.goto('/')
    await page
      .getByRole('navigation', { name: 'Desktop applications' })
      .getByRole('link', { name: 'Settings' })
      .click()
    await page.getByRole('tab', { name: 'Storage', exact: true }).press('Enter')
    await page.getByRole('button', { name: 'View devices' }).press('Enter')
    const panel = page.getByRole('region', { name: 'Device activity' })
    const button = panel.getByRole('button', { name: 'Measure activity' })
    await expect(button).toBeVisible()
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab')
    await expect(button).toBeFocused()
    expect(calls).toBe(0)
    await page.keyboard.press('Enter')
    await expect(panel.getByText('Measuring…')).toBeVisible()
    await page.keyboard.press('Enter')
    release()
    await expect(panel.getByText('4.0 KB/s')).toBeVisible()
    await expect(panel.getByText('Unknown')).toBeVisible()
    await expect(button).toBeFocused()
    expect(calls).toBe(1)
    for (const zoom of [100, 200]) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size + '%'
      }, zoom)
      await panel.evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await accessible(page)
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await capture(page, 'rates' + zoom, info.project.name, theme)
    }
    await page.keyboard.press('Enter')
    await expect(panel.getByText(/Activity unknown/)).toBeVisible()
    await expect(panel.getByText('4.0 KB/s')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Retry devices' })).toBeFocused()
    await expect(panel).toHaveCount(0)
    await expect(page.getByText('Home SSD')).toHaveCount(0)
    expect(calls).toBe(3)
  })
}
