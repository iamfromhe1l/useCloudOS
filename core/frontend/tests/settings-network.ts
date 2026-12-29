import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

export function registerNetworkTests() {
  test('Local access uses browser observations and rechecks the existing session on reconnect', async ({
    page,
    context,
  }, info) => {
    const theme = info.project.name === 'compact' ? 'light' : 'dark'
    await preparePage(page, theme)
    let reads = 0
    let reconnecting = false
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/api/v1/session', async (route) => {
      reads++
      if (reconnecting) await pending
      return route.fallback()
    })
    await page.goto('/settings?section=network&private=hidden-value#private')
    const panel = page.getByRole('tabpanel')
    await expect(panel.getByText('Signed in at last check')).toBeVisible()
    await expect(panel.getByText(new URL(page.url()).origin, { exact: true })).toBeVisible()
    await expect(panel).not.toContainText('hidden-value')
    await expect(panel.getByText('HTTP', { exact: true })).toBeVisible()
    await expect(panel.getByText('Secure context', { exact: true })).toBeVisible()
    await expect(panel.getByText('Unencrypted connection')).toBeVisible()
    await expect(panel.locator('.bg-warning-container.text-on-warning-container')).toContainText(
      'Unencrypted connection',
    )
    await expect(panel.getByText(/HTTP does not encrypt/)).toBeVisible()
    const before = reads
    const guide = panel.getByText('Connect a phone at home')
    await guide.press('Enter')
    await expect(panel.getByText(/Installation depends/)).toBeVisible()
    await expect(guide).toBeFocused()
    await assertShellGeometry(page)
    const results = await new AxeBuilder({ page }).analyze()
    expect(
      results.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? '')),
    ).toEqual([])
    expect(reads).toBe(before)
    if (process.env.USECLOUD_SETTINGS_EVIDENCE) {
      await panel.getByText(/Installation depends/).scrollIntoViewIfNeeded()
      await page.screenshot({
        path:
          process.env.USECLOUD_SETTINGS_EVIDENCE +
          '/' +
          info.project.name +
          '-' +
          theme +
          '-guide.png',
        animations: 'disabled',
      })
    }
    reconnecting = true
    await context.setOffline(true)
    await expect(page.getByRole('dialog', { name: 'You’re offline' })).toBeVisible()
    await context.setOffline(false)
    await expect(page.getByRole('dialog', { name: /Checking your connection/ })).toBeVisible()
    await expect(page.locator('[role=tabpanel][data-state=active]')).toContainText('Unconfirmed')
    release()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(panel.getByText('Signed in at last check')).toBeVisible()
    await expect(page).toHaveURL(/section=network/)
  })

  test('Local access treats unsupported security signals conservatively', async ({
    page,
  }, info) => {
    await preparePage(page, 'dark')
    const unavailable = info.project.name === 'compact' || info.project.name === 'medium'
    await page.addInitScript(
      (unknown) =>
        Object.defineProperty(window, 'isSecureContext', { value: unknown ? undefined : false }),
      unavailable,
    )
    await page.goto('/settings?section=network')
    const panel = page.getByRole('tabpanel')
    await expect(
      panel.getByText(unavailable ? 'Unknown' : 'Not a secure context', { exact: true }),
    ).toBeVisible()
    await expect(panel.getByText(/HTTP does not encrypt/)).toBeVisible()
  })
}
