import { expect, type Page, test } from '@playwright/test'

import type { Filesystem } from '@/entities/storage'

import { preparePage } from './helpers'

export function registerCapacityTest(
  theme: string,
  root: Filesystem,
  data: Filesystem,
  accessible: (page: Page) => Promise<void>,
  capture: (page: Page, state: string, project: string, theme: string) => Promise<void>,
) {
  const GB = 1024 ** 3

  test('Storage headroom and device details in ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    await preparePage(page, theme)
    let fail = false
    let available = 8
    let requests = 0
    await page.route('**/api/v1/storage/filesystems', (route) => {
      expect(route.request().method()).toBe('GET')
      requests++
      return fail
        ? route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } })
        : route.fulfill({
            json: { filesystems: [root, { ...data, available_bytes: available * GB }] },
          })
    })
    await page.goto('/')
    await page
      .getByRole('navigation', { name: 'Desktop applications' })
      .getByRole('link', { name: 'Settings' })
      .click()
    const tab = page.getByRole('tab', { name: 'Storage', exact: true })
    await tab.click()
    const size = page.getByRole('textbox', { name: 'Transfer size (GB)' })
    await expect(page.getByText(/Low available space/)).toBeVisible()
    await expect(page.getByText('Reported bytes')).toHaveCount(0)
    const calls = requests
    await page.getByRole('button', { name: 'Refresh', exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'View devices', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(size).toBeFocused()
    await size.fill('0')
    await expect(page.getByText(/Enter a positive/)).toBeVisible()
    await size.fill('8')
    await expect(page.getByText(/No margin left/)).toBeVisible()
    await size.fill('10')
    await expect(page.getByText(/2.0 GB short/)).toBeVisible()
    await expect(page.getByText(/32 GB would remain/)).toBeVisible()
    expect(requests).toBe(calls)
    await accessible(page)
    await capture(page, 'estimate', info.project.name, theme)
    fail = true
    await page.getByRole('button', { name: 'Refresh', exact: true }).press('Enter')
    await expect(page.getByRole('alert')).toContainText('Could not refresh')
    await expect(page.getByText(/Estimate paused/)).toBeVisible()
    await expect(page.getByText(/Low available space|GB short/)).toHaveCount(0)
    await capture(page, 'estimate-stale', info.project.name, theme)
    fail = false
    available = 0
    await page.getByRole('button', { name: 'Retry', exact: true }).press('Enter')
    await expect(page.getByText(/No available space reported/)).toBeVisible()
    await expect(page.getByText(/10 GB short/)).toBeVisible()
    await page.getByRole('button', { name: 'Clear size' }).press('Enter')
    await expect(size).toBeFocused()
    await expect(size).toHaveValue('')
    await page.getByRole('tab', { name: 'Device info', exact: true }).click()
    await page.getByRole('switch', { name: 'Developer mode' }).press('Space')
    await tab.click()
    const disk = page.getByRole('group', { name: 'Data space (filesystem /data)' })
    await expect(disk.getByText('Reported bytes')).toBeVisible()
    await expect(disk).toContainText(String(32 * GB))
    await disk.scrollIntoViewIfNeeded()
    await accessible(page)
    await capture(page, 'capacity-details', info.project.name, theme)
  })
}
