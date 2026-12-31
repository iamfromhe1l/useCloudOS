import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertShellGeometry } from './helpers'
import { prepareLaunchers } from './home-launcher-reflow'

for (const theme of ['light', 'dark']) {
  test('Home finds a specific installed app locally in ' + theme, async ({ page }) => {
    const names = Array.from({ length: 30 }, (_, i) => 'Fixture ' + i)
    names[0] = 'Café'
    names[29] = 'Cafe\u0301'
    await prepareLaunchers(page, theme, names)
    const calls: string[] = []
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (
        path.startsWith('/api/v1/apps') ||
        path.startsWith('/app-assets/') ||
        path.startsWith('/api/apps/') ||
        request.method() !== 'GET'
      )
        calls.push(request.method() + ' ' + path)
    })
    await page.goto('/')
    const find = page.getByRole('searchbox', { name: 'Find an app' })
    await find.waitFor()
    const nav = page.getByRole('navigation', { name: 'Desktop applications' })
    await expect(nav.getByRole('link')).toHaveCount(32)
    const before = calls.slice()
    await find.fill('No such name')
    await expect(page.getByText('No matching apps')).toBeVisible()
    await find.press('Escape')
    await expect(find).toBeFocused()
    await expect(find).toHaveValue('')
    await find.fill('CAFÉ')
    await expect(nav.getByRole('link')).toHaveCount(2)
    await page.getByRole('button', { name: 'Clear app search' }).click()
    await expect(find).toBeFocused()
    await find.fill('fixture-29')
    const match = nav.getByRole('link', { name: /fixture-29/ })
    await expect(match).toHaveAttribute('href', '/apps/fixture-29')
    await assertShellGeometry(page)
    expect(
      (await new AxeBuilder({ page }).include('[aria-labelledby="home-apps"]').analyze())
        .violations,
    ).toEqual([])
    await find.press('Tab')
    await page.keyboard.press('Tab')
    await expect(match).toBeFocused()
    expect(calls).toEqual(before)
    await page.route('**/app-assets/**', (route) => route.abort())
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/apps\/fixture-29$/)
  })
}
