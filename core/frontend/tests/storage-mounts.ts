import { expect, type Page, test } from '@playwright/test'

import type { Filesystem } from '@/entities/storage'

import { preparePage } from './helpers'

export function registerMountTest(
  theme: string,
  root: Filesystem,
  data: Filesystem,
  accessible: (page: Page) => Promise<void>,
  capture: (page: Page, state: string, project: string, theme: string) => Promise<void>,
) {
  test('Storage mount diagnostics in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    const system = { ...root, mount_mode: 'read-write' } as const
    const restricted = {
      ...data,
      mount_mode: 'read-only',
      root_mount_relation: 'different',
    } as const
    let rows: Filesystem[] = [system, restricted]
    let fail = false
    await page.route('**/api/v1/storage/filesystems', (route) => {
      expect(route.request().method()).toBe('GET')
      return fail
        ? route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } })
        : route.fulfill({ json: { filesystems: rows } })
    })
    const shot = (state: string) => capture(page, 'mount-' + state, info.project.name, theme)
    await page.goto('/')
    await page
      .getByRole('navigation', { name: 'Desktop applications' })
      .getByRole('link', { name: 'Settings' })
      .press('Enter')
    const tab = page.getByRole('tab', { name: 'Storage', exact: true })
    await tab.press('Enter')
    const refresh = page.getByRole('button', { name: 'Refresh', exact: true })
    const size = page.getByRole('textbox', { name: 'Transfer size (GB)' })
    const warning = page.getByText(/Files cannot be saved/)
    await expect(warning).toBeVisible()
    await expect(page.getByText(/different mounts.*share a physical drive/)).toBeVisible()
    await expect(page.getByText(/lack permission/)).toBeVisible()
    await expect(page.getByText(/Mount mode at/)).toHaveCount(0)
    await accessible(page)
    await shot('different')
    await refresh.focus()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'View devices', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(size).toBeFocused()
    await size.fill('10')
    await expect(page.getByRole('listitem').filter({ hasText: 'Read-only' })).toContainText(
      '20 GB would remain',
    )
    fail = true
    await refresh.press('Enter')
    await expect(page.getByRole('alert')).toContainText('last known readings')
    await expect(page.getByText(/Mount information is unconfirmed/)).toBeVisible()
    await expect(
      page.getByText(/Read-only|different mounts|would remain|lack permission/),
    ).toHaveCount(0)
    await expect(page.getByText(/Estimate paused/)).toBeVisible()
    await shot('stale')
    fail = false
    rows = [system, { ...system, mount_point: '/data', root_mount_relation: 'same' }]
    await page.getByRole('button', { name: 'Retry', exact: true }).press('Enter')
    await expect(page.getByText(/share one mount/)).toBeVisible()
    await expect(page.getByText('Read-write', { exact: true })).toHaveCount(2)
    await expect(page.getByText(/32 GB would remain/)).toHaveCount(2)
    await expect(refresh).toBeFocused()
    await shot('same')
    rows = [root, { ...data, mount_mode: 'unknown', root_mount_relation: 'unknown' }]
    await refresh.press('Enter')
    await expect(page.getByText('Mode unknown')).toHaveCount(2)
    await expect(page.getByText(/share a mount is unknown/)).toBeVisible()
    await expect(warning).toHaveCount(0)
    rows = [root]
    await refresh.press('Enter')
    await expect(page.getByText('Data space not reported')).toBeVisible()
    await expect(page.getByText(/share a mount/)).toHaveCount(0)
    rows = [system, restricted]
    await refresh.press('Enter')
    await expect(warning).toBeVisible()
    await page.getByRole('tab', { name: 'Device info', exact: true }).click()
    await page.getByRole('switch', { name: 'Developer mode' }).press('Space')
    await tab.click()
    const details = page.getByText('Mount mode at /data', { exact: true })
    await expect(details).toBeVisible()
    await details.scrollIntoViewIfNeeded()
    await accessible(page)
    await shot('developer')
  })
}
