import { expect, type Page, test } from '@playwright/test'

import type { Filesystem } from '@/entities/storage'

import { preparePage } from './helpers'

export function registerPausedStorageTest(
  theme: string,
  root: Filesystem,
  data: Filesystem,
  accessible: (page: Page) => Promise<void>,
  capture: (page: Page, state: string, project: string, theme: string) => Promise<void>,
) {
  test('Storage paused first and cached reads in ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    await preparePage(page, theme)
    let readings = [root]
    let requests = 0
    await page.route('**/api/v1/storage/filesystems', (route) => {
      expect(route.request().method()).toBe('GET')
      requests++
      return route.fulfill({ json: { filesystems: readings } })
    })
    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
    // Synthetic query-manager events; the browser network remains unchanged.
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
    await page.getByRole('tab', { name: 'Storage', exact: true }).click()
    const system = page.getByRole('group', { name: 'System space (filesystem /)' })
    const disk = page.getByRole('group', { name: 'Data space (filesystem /data)' })
    const waiting = page.getByRole('button', { name: 'Waiting…' })
    const refresh = page.getByRole('button', { name: 'Refresh', exact: true })
    await expect(
      page.getByText(
        'Waiting for connection. Storage information is unavailable until the read resumes.',
      ),
    ).toBeVisible()
    await expect(waiting).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByText('Reading storage…')).toHaveCount(0)
    await expect(page.getByRole('progressbar')).toHaveCount(0)
    await expect(page.getByText('Data space not reported')).toHaveCount(0)
    for (let attempt = 0; attempt < 10; attempt++) {
      await page.keyboard.press('Tab')
      if (await waiting.evaluate((element) => element === document.activeElement)) break
    }
    await expect(waiting).toBeFocused()
    await page.keyboard.press('Enter')
    expect(requests).toBe(0)
    await accessible(page)
    await capture(page, 'paused-initial', info.project.name, theme)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(system.getByText('42 GB', { exact: true })).toBeVisible()
    await expect(page.getByText('Data space not reported')).toBeVisible()
    await expect(refresh).toBeFocused()
    expect(requests).toBe(1)
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))
    await page.keyboard.press('Enter')
    await expect(
      page.getByText(
        'Waiting for connection. Showing last known readings; current usage is unconfirmed.',
      ),
    ).toBeVisible()
    await expect(waiting).toHaveAttribute('aria-disabled', 'true')
    await expect(waiting).toBeFocused()
    await expect(system.getByText('42 GB', { exact: true })).toBeVisible()
    await expect(page.getByText('Data space not reported')).toHaveCount(0)
    await page.keyboard.press('Enter')
    expect(requests).toBe(1)
    await accessible(page)
    await expect(page.getByText('Mount information is unconfirmed.')).toBeVisible()
    await expect(page.getByText('42 GB available')).toHaveCount(0)
    await capture(page, 'paused-cached', info.project.name, theme)
    readings = [root, data]
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(disk.getByText('30 GB', { exact: true })).toBeVisible()
    await expect(page.getByText('Data space not reported')).toHaveCount(0)
    await expect(refresh).toBeFocused()
    await expect(refresh).not.toHaveAttribute('aria-disabled', 'true')
    expect(requests).toBe(2)
    await accessible(page)
    await capture(page, 'paused-resumed', info.project.name, theme)
  })
}
