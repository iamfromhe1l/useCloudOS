import { expect, test } from '@playwright/test'

import { app, fixture, shot } from './home-setup-fixture'

for (const theme of ['dark', 'light']) {
  test('Home shortcut text reflows in ' + theme, async ({ page }, info) => {
    const state = await fixture(page, theme)
    state.apps = [app('files'), app('backup')]
    await page.goto('/')
    const group = page.getByRole('navigation', { name: 'App shortcuts' })
    const files = group.getByRole('link', { name: 'Browse files' })
    const backup = group.getByRole('link', { name: 'Open Backup' })
    await expect(files).toHaveAttribute('href', '/apps/files')
    await expect(backup).toHaveAttribute('href', '/apps/backup')
    await page.evaluate(() => document.fonts.ready)
    await page.getByText('Household archive', { exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(files).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(backup).toBeFocused()
    for (const scale of [100, 200]) {
      await page.evaluate((size) => (document.documentElement.style.fontSize = size + '%'), scale)
      await backup.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await expect(backup).toBeFocused()
      await shot(page, info, theme + '-' + scale)
      for (const link of [files, backup]) {
        const metrics = await link.evaluate((el) => {
          const label = el.querySelector('[id^="home-shortcut-"]')!.previousElementSibling!
          const range = document.createRange()
          range.selectNodeContents(label)
          return {
            lines: range.getClientRects().length,
            overflow: el.scrollWidth - el.clientWidth,
            height: el.clientHeight,
          }
        })
        expect(metrics.height).toBeLessThan(page.viewportSize()!.height)
        expect.soft(metrics.lines).toBeLessThanOrEqual(2)
        expect.soft(metrics.overflow).toBe(0)
      }
    }
    // Stress a longer localized label without changing its accessible route.
    const long = await backup.evaluate((el) => {
      const label = el.querySelector('[id^="home-shortcut-"]')!.previousElementSibling!
      const original = label.textContent
      label.textContent = 'Open household backup and recovery options'
      const range = document.createRange()
      range.selectNodeContents(label)
      const result = {
        lines: range.getClientRects().length,
        overflow: el.scrollWidth - el.clientWidth,
      }
      label.textContent = original
      return result
    })
    expect(long.lines).toBeLessThanOrEqual(7)
    expect(long.overflow).toBe(0)
    await page.getByText('Household archive', { exact: true }).press('Enter')
    await expect(files).toBeHidden()
    for (let i = 0; i < 5 && !(await backup.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab')
    await expect(backup).toBeFocused()
    await expect(backup).toBeInViewport()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/apps\/backup$/)
  })
}
