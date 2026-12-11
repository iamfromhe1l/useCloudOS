import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

for (const theme of ['dark', 'light']) {
  for (const [palette, seed] of [
    ['moss', '#a7c957'],
    ['lavender', '#9475b5'],
  ] as const) {
    test(`shell navigation in ${theme} with ${palette}`, async ({ page }, info) => {
      await preparePage(page, theme)
      await page.addInitScript(
        (value) => localStorage.setItem('usecloudos-theme-seed', value),
        seed,
      )
      const capture = async (state: string) => {
        await page.evaluate(() => document.fonts.ready)
        const directory = process.env.USECLOUD_DS3_SHELL_EVIDENCE
        if (directory) {
          await mkdir(directory, { recursive: true })
          await page.screenshot({
            path: join(directory, `${info.project.name}-${theme}-${palette}-${state}.png`),
          })
        }
      }
      await page.goto('/')
      const capacity = page.getByRole('meter', { name: 'Available data storage' })
      await expect(capacity).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      await expect(page.locator('html')).toHaveAttribute('data-theme-seed', seed)
      await assertShellGeometry(page)
      await capture('home')
      const controls = page.getByRole('button', { name: 'Open control center' })
      await controls.press('Enter')
      await expect(page.getByRole('dialog', { name: 'Control Center' })).toBeVisible()
      await expect(page.getByText('No recent system events')).toBeVisible()
      await capture('controls')
      await page.keyboard.press('Escape')
      await expect(controls).toBeFocused()
      await page
        .getByRole('navigation', { name: 'Desktop applications' })
        .getByRole('link', { name: 'Containers' })
        .click()
      await expect(
        page.getByRole('button', { name: 'Close Containers', exact: true }),
      ).toBeVisible()
      await expect(page.getByText('example-container', { exact: true })).toBeVisible()
      await assertShellGeometry(page)
      await capture('window')
      await page.route('**/api/v1/session', (route) =>
        route.fulfill({
          status: 401,
          json: { error: { code: 'UNAUTHORIZED', message: 'Sign in required' } },
        }),
      )
      await page.reload()
      await expect(page.getByRole('heading', { name: 'Welcome home' })).toBeVisible()
      await capture('login')
    })
  }
}

test('expanded text, forced colors and keyboard keep shell actions reachable', async ({ page }) => {
  await preparePage(page, 'dark')
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await page.goto('/')
  await page.addStyleTag({ content: 'html { font-size: 200%; }' })
  const details = page.getByText('Technical details', { exact: true })
  await details.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'System widgets' })).toBeVisible()
  await assertShellGeometry(page)
  const control = page.getByRole('button', { name: 'Open control center' })
  await control.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Control Center' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Close control center' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(control).toBeFocused()
})
