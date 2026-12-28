import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from '../../../../core/frontend/tests/helpers'

for (const theme of ['dark', 'light'] as const) {
  test('reviews only returned lines locally in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    const sent: string[] = []
    let status = 200
    let logs = 'ready\n[db].* connected\nother output\n[DB].* retry scheduled\n'
    await page.route('**/api/apps/containers/containers/container-123/logs?*', (r) => {
      const req = r.request()
      sent.push(req.method() + ' ' + new URL(req.url()).search)
      return r.fulfill({
        status,
        json:
          status === 200
            ? { logs, truncated: Boolean(logs) }
            : { error: { message: 'Unavailable' } },
      })
    })
    await page.addInitScript(() => {
      const copies: string[] = []
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (value: string) => {
            if (copies.length) throw new Error('Unavailable')
            copies.push(value)
          },
        },
      })
      Object.assign(window, { copies })
    })
    const copies = () => page.evaluate(() => (window as Window & { copies?: string[] }).copies)
    await page.goto('/apps/containers')
    await page.getByRole('button', { name: 'More actions for example-container' }).press('Enter')
    await page.getByRole('menuitem', { name: 'Logs', exact: true }).press('Enter')
    const panel = page.getByRole('region', { name: 'Container logs' })
    const filter = panel.getByRole('textbox', { name: 'Filter returned lines' })
    const copy = panel.getByRole('button', { name: 'Copy shown lines' })
    const refresh = panel.getByRole('button', { name: 'Refresh logs' })
    await expect(panel.getByText(/response was truncated/)).toBeVisible()
    await expect(panel.getByText(/last 200 lines/)).toBeVisible()
    await expect(panel.getByRole('heading')).toContainText('container-123')
    await filter.fill('[DB].*')
    await expect(panel.getByText('2 of 4 lines shown.')).toBeVisible()
    await expect(panel.locator('pre')).toHaveText('[db].* connected\n[DB].* retry scheduled')
    await assertShellGeometry(page)
    await filter.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const output = process.env.USECLOUD_LOG_EVIDENCE
    if (output)
      await page.screenshot({
        path: output + '/' + info.project.name + '-' + theme + '.png',
        animations: 'disabled',
      })
    const { violations } = await new AxeBuilder({ page })
      .include('[data-app-window]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(violations).toEqual([])
    const enlarged = await page.addStyleTag({ content: 'html { font-size: 200% }' })
    expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await enlarged.evaluate((node) => node.remove())
    await page.keyboard.press('Tab')
    await expect(panel.getByRole('button', { name: 'Clear filter' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(panel.locator('pre')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(copy).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(panel.getByText('Shown lines copied.')).toBeVisible()
    expect(await copies()).toEqual(['[db].* connected\n[DB].* retry scheduled'])
    await copy.press('Enter')
    await expect(panel.getByText(/Clipboard unavailable/)).toBeVisible()
    await filter.fill('missing')
    await expect(panel.getByText('No matching lines.')).toBeVisible()
    await expect(copy).toBeDisabled()
    await panel.getByRole('button', { name: 'Clear filter' }).press('Enter')
    await expect(filter).toBeFocused()
    expect(sent).toEqual(['GET ?tail=200'])
    status = 503
    await refresh.press('Enter')
    await expect(panel.getByText(/Showing saved logs/)).toBeVisible()
    await expect(refresh).toBeFocused()
    await expect(copy).toBeDisabled()
    await expect(panel.locator('pre')).toContainText('ready')
    status = 403
    await refresh.press('Enter')
    await expect(panel.getByText('Failed to load container logs.')).toBeVisible()
    await expect(panel.getByRole('heading')).toBeFocused()
    await expect(panel.locator('pre')).toHaveCount(0)
    await expect(copy).toHaveCount(0)
    status = 200
    logs = ''
    await panel.getByRole('button', { name: 'Retry' }).press('Enter')
    await expect(panel.getByText('No log output.')).toBeVisible()
    await expect(panel.getByRole('heading')).toBeFocused()
    await expect(panel.getByText(/response was truncated/)).toHaveCount(0)
    expect(await copies()).toHaveLength(1)
    expect(sent.every((value) => value === 'GET ?tail=200')).toBe(true)
  })
}
