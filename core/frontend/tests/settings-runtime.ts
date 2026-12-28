import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'
type Evidence = (page: Page, project: string, theme: string, state: string) => Promise<void>
export function registerRuntimeTests(evidence: Evidence) {
  for (const theme of ['dark', 'light']) {
    test('Settings runtime review ' + theme, async ({ page }, info) => {
      await preparePage(page, theme)
      let outcome = 200
      let hold: Promise<void> | undefined
      let release: () => void = () => {}
      const apps = ['Files', 'Backup', 'Photos', 'Notes'].map((name, i) => ({
        manifest: {
          backend:
            i < 2
              ? {
                  type: 'native',
                  executable: 'backend/service',
                  socket: name.toLowerCase() + '.sock',
                  routes: [{ method: 'GET', path: '/entries', permission: 'storage.shared.read' }],
                }
              : undefined,
          frontend:
            i === 3
              ? { type: 'web-component', entry: 'frontend/index.js', element: 'uc-notes' }
              : undefined,
          metadata: { id: name.toLowerCase(), name, version: '1.0.0', author: 'Example' },
          runtime: { type: i === 2 ? 'container' : 'native' },
          navigation: { icon: 'apps', colorRole: 'primary' },
          permissions: i < 2 ? ['storage.shared.read'] : [],
        },
        status: ['running', 'failed', 'stopped', 'ready'][i],
        grants: [],
        trust: 'verified',
        installedAt: '2026-01-01T00:00:00Z',
        updateSnapshot: String(i).repeat(64),
        packageBytes: i === 1 ? undefined : 1048576 * (i + 1),
      }))
      await page.route('**/api/v1/apps', async (route) => {
        expect(route.request().method()).toBe('GET')
        await hold
        const json = {
          systemApplications: [
            {
              id: 'settings',
              name: 'Settings',
              route: '/settings',
              icon: 'settings',
              colorRole: 'primary',
              desktop: true,
              dock: true,
            },
          ],
        }
        return route.fulfill({ status: outcome, json: { ...json, applications: apps } })
      })
      await page.goto('/settings?section=apps')
      const pane = page.getByRole('tabpanel')
      await expect(pane.getByRole('heading', { name: 'Files', exact: true })).toBeVisible()
      const shot = (name: string) => evidence(page, info.project.name, theme, 'runtime-' + name)
      const entry = pane.getByRole('link', { name: 'App status' })
      await expect(entry).toBeVisible()
      await shot('entry')
      await page.getByRole('tab', { name: 'Apps', exact: true }).focus()
      for (let i = 0; i < 5 && !(await entry.evaluate((el) => document.activeElement === el)); i++)
        await page.keyboard.press('Tab')
      await expect(entry).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(pane.getByRole('heading', { name: 'App status' })).toBeFocused()
      await page.keyboard.press('Tab')
      const refresh = pane.getByRole('button', { name: 'Refresh', exact: true })
      await expect(refresh).toBeFocused()
      await expect(pane.getByText('Running', { exact: true })).toBeVisible()
      await shot('overview')
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
      await expect
        .poll(() => pane.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
        .toBe(true)
      await expect(refresh).toBeFocused()
      await expect(refresh).toBeInViewport({ ratio: 1 })
      await expect
        .poll(() =>
          refresh.evaluate((el) => {
            const rect = el.getBoundingClientRect()
            const region = el.closest('[role="region"]')!.getBoundingClientRect()
            return (
              rect.top >= Math.max(0, region.top) &&
              rect.bottom <= Math.min(window.innerHeight, region.bottom) &&
              rect.left >= Math.max(0, region.left) &&
              rect.right <= Math.min(window.innerWidth, region.right)
            )
          }),
        )
        .toBe(true)
      await shot('text-200')
      await page.evaluate(() => {
        document.documentElement.style.fontSize = ''
      })
      const original = page.viewportSize()!
      await page.setViewportSize({
        width: Math.floor(original.width / 2),
        height: Math.floor(original.height / 2),
      })
      await expect
        .poll(() => pane.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
        .toBe(true)
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      const review = pane.getByRole('button', { name: 'Review · 2' })
      await expect(review).toBeFocused()
      await expect(review).toBeInViewport()
      await shot('half-viewport')
      await page.setViewportSize(original)
      await page.keyboard.press('Enter')
      await expect(pane.getByText('Files', { exact: true })).toHaveCount(0)
      await expect(pane.getByText('Check failed')).toBeVisible()
      await expect(pane.getByText('Stopped')).toBeVisible()
      hold = new Promise<void>((resolve) => {
        release = resolve
      })
      outcome = 503
      await refresh.press('Enter')
      await expect(pane.getByText('Checking registry…')).toBeVisible()
      await expect(refresh).toHaveAttribute('aria-disabled', 'true')
      await expect(pane.getByText('Last · Stopped')).toBeVisible()
      await shot('pending')
      release()
      hold = undefined
      await expect(pane.getByText(/Refresh failed/)).toBeVisible()
      await expect(pane.getByText('Latest read')).toHaveCount(0)
      await expect(pane.getByText('Last · Stopped')).toBeVisible()
      await shot('stale')
      outcome = 403
      await refresh.press('Enter')
      await expect(pane.getByText('Registry access denied')).toBeVisible()
      await expect(pane.getByText('Backup', { exact: true })).toHaveCount(0)
      await shot('denied')
      await expect(refresh).toHaveAttribute('aria-disabled', 'false')
      outcome = 200
      apps[1].status = 'running'
      apps[1].updateSnapshot = 'e'.repeat(64)
      await refresh.press('Enter')
      await expect(pane.getByText('Latest read')).toBeVisible()
      await expect(pane.getByText('Check failed')).toHaveCount(0)
      await expect(pane.getByRole('button', { name: 'Review · 1' })).toBeVisible()
      await shot('recovered')
      await pane.getByRole('link', { name: 'Back to Apps' }).press('Enter')
      await expect(entry).toBeFocused()
    })
  }

  test('Settings runtime requires an administrator on direct navigation', async ({ page }) => {
    await preparePage(page, 'dark')
    await page.route('**/api/v1/session', (route) =>
      route.fulfill({ json: { id: 'member', username: 'member', role: 'user' } }),
    )
    await page.goto('/settings?section=apps&view=runtime')
    const pane = page.getByRole('tabpanel')
    await expect(pane.getByText('Administrator session required.')).toBeVisible()
    await expect(pane.getByRole('button', { name: 'Refresh' })).toHaveCount(0)
    await expect(pane.getByRole('list')).toHaveCount(0)
  })
}
