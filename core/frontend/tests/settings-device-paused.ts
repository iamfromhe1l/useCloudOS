import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

type Evidence = (page: Page, project: string, theme: string, state: string) => Promise<void>

// Register in the existing Settings CI spec. Only synthetic browser events
// change the query manager's state; the mocked GET and browser network stay local.
export function registerPausedDeviceTests(evidence: Evidence) {
  for (const theme of ['light', 'dark']) {
    test(`Device information paused and resumed ${theme}`, async ({ page }, info) => {
      await preparePage(page, theme)
      let device = {
        hostname: 'paused-cloud-fixture',
        os: { name: 'Debian GNU/Linux', version: '13' },
        kernel: { release: '6.12-paused-fixture', architecture: 'x86_64' },
        uptime_seconds: 123,
      }
      let requests = 0
      await page.route('**/api/v1/system/info', (route) => {
        expect(route.request().method()).toBe('GET')
        requests++
        return route.fulfill({ json: device })
      })
      await page.goto('/settings')
      const section = page.getByRole('tab', { name: 'Device info', exact: true })
      await expect(page.getByRole('tab', { name: 'Appearance', exact: true })).toHaveAttribute(
        'aria-selected',
        'true',
      )
      await page.evaluate(() => window.dispatchEvent(new Event('offline')))
      await section.click()
      const pane = page.getByRole('tabpanel')
      const waiting = pane.getByRole('button', { name: 'Waiting…', exact: true })
      await expect(
        pane.getByText(
          'Waiting for connection. Device information is unavailable until the read resumes.',
        ),
      ).toBeVisible()
      await expect(waiting).toHaveAttribute('aria-disabled', 'true')
      await expect(pane.getByRole('switch', { name: 'Developer mode' })).toHaveCount(0)
      await waiting.focus()
      await page.keyboard.press('Enter')
      expect(requests).toBe(0)
      await evidence(page, info.project.name, theme, 'device-paused-initial')
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      await expect(pane.getByText(device.hostname)).toBeVisible()
      const refresh = pane.getByRole('button', { name: 'Refresh', exact: true })
      await expect(refresh).toBeFocused()
      expect(requests).toBe(1)

      const details = pane.getByRole('switch', { name: 'Developer mode' })
      await details.focus()
      await page.keyboard.press('Enter')
      await expect(pane.getByText(device.kernel.release)).toBeVisible()
      await page.evaluate(() => window.dispatchEvent(new Event('offline')))
      await refresh.focus()
      await page.keyboard.press('Enter')
      await expect(
        pane.getByText(
          'Waiting for connection. Showing last known details; current values are unconfirmed.',
        ),
      ).toBeVisible()
      await expect(waiting).toHaveAttribute('aria-disabled', 'true')
      await expect(pane.getByText(device.hostname)).toBeVisible()
      await expect(pane.getByText(device.kernel.release)).toBeVisible()
      await page.keyboard.press('Enter')
      expect(requests).toBe(1)
      await page.keyboard.press('Tab')
      await expect(details).toBeFocused()
      await evidence(page, info.project.name, theme, 'device-paused-cached')
      device = {
        ...device,
        hostname: 'resumed-cloud-fixture',
        kernel: { ...device.kernel, release: '6.13-resumed-fixture' },
      }
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      await expect(pane.getByText(device.hostname)).toBeVisible()
      await expect(pane.getByText(device.kernel.release)).toBeVisible()
      await expect(details).toBeFocused()
      await expect(refresh).not.toHaveAttribute('aria-disabled', 'true')
      expect(requests).toBe(2)
    })
  }
}
