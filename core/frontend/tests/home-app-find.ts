import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { assertShellGeometry } from './helpers'

export function registerHomeAppFindTests(
  prepareLaunchers: typeof import('./home-launcher-reflow').prepareLaunchers,
) {
  for (const theme of ['light', 'dark']) {
    test('Home finds a specific installed app locally in ' + theme, async ({ page }) => {
      const names = Array.from({ length: 30 }, (_, i) => 'Fixture ' + i)
      names[0] = 'Café'
      names[29] = 'Cafe\u0301'
      names[1] = 'Café · fixture-29'
      await prepareLaunchers(page, theme, names, 0)
      const asset = '/app-assets/fixture-0/1.0.0/assets/icon.svg'
      const icons: string[] = []
      await page.route('**' + asset, (route) =>
        route.fulfill({
          contentType: 'image/svg+xml',
          headers: { 'Cache-Control': 'no-store' },
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="6"/></svg>',
        }),
      )
      const calls: string[] = []
      page.on('request', (request) => {
        const path = new URL(request.url()).pathname
        if (path === asset && request.method() === 'GET') {
          icons.push(path)
          return
        }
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
      const icon = nav.locator('img')
      async function loaded() {
        await icon.scrollIntoViewIfNeeded()
        await expect
          .poll(() => icon.evaluate((element) => (element as HTMLImageElement).naturalWidth))
          .toBe(16)
      }
      await loaded()
      expect(icons).toEqual([asset])
      const before = calls.slice()
      await find.fill('No such name')
      await expect(page.getByText('No matching apps')).toBeVisible()
      expect(icons).toHaveLength(1)
      await find.press('Escape')
      await expect(find).toBeFocused()
      await expect(find).toHaveValue('')
      await loaded()
      const restored = icons.length
      expect(restored).toBeLessThanOrEqual(2)
      await find.fill('CAFÉ')
      await expect(nav.getByRole('link')).toHaveCount(3)
      await expect(
        nav.getByRole('link', { name: 'Café · fixture-29', exact: true }),
      ).toHaveAttribute('href', '/apps/fixture-1')
      await expect(nav.locator('img')).toHaveCount(0)
      expect(icons).toHaveLength(restored)
      await page.getByRole('button', { name: 'Clear app search' }).click()
      await expect(find).toBeFocused()
      await loaded()
      const cleared = icons.length
      expect(cleared).toBeLessThanOrEqual(restored + 1)
      await find.fill('fixture-29')
      await expect(nav.getByRole('link')).toHaveCount(2)
      const match = nav.getByRole('link', { name: 'Cafe\u0301 · ID: fixture-29', exact: true })
      await expect(match).toHaveAttribute('href', '/apps/fixture-29')
      await assertShellGeometry(page)
      expect(
        (await new AxeBuilder({ page }).include('[aria-labelledby="home-apps"]').analyze())
          .violations,
      ).toEqual([])
      await find.press('Tab')
      await page.keyboard.press('Tab')
      await expect(nav.getByRole('link', { name: 'Café · fixture-29', exact: true })).toBeFocused()
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
      await expect(match).toBeFocused()
      expect(icons).toHaveLength(cleared)
      await test.info().attach('lazy-icon-requests', {
        body: JSON.stringify({ initial: 1, afterEscape: restored, afterClear: cleared }),
        contentType: 'application/json',
      })
      expect(calls).toEqual(before)
      await page.route('**/app-assets/**', (route) => route.abort())
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(/\/apps\/fixture-29$/)
    })

    for (const outcomes of [['removed', 'small'], ['moved', 'retained'], ['denied']]) {
      test(
        'Home launcher focus on refresh ' + outcomes.join(' then ') + ' ' + theme,
        async ({ page }) => {
          await page.clock.install()
          const names = Array.from({ length: 12 }, (_, i) => 'Fixture ' + i)
          await prepareLaunchers(page, theme, names)
          await page.goto('/')
          const field = page.getByRole('searchbox', { name: 'Find an app' })
          const heading = page.getByRole('heading', { name: 'Your apps', exact: true })
          const region = page.getByRole('region', { name: 'Your apps' })
          for (const outcome of outcomes) {
            const chosen = outcome === 'retained' ? 0 : names.length - 1
            await field.fill('fixture-' + chosen)
            await field.press('Tab')
            await page.keyboard.press('Tab')
            const link = region.getByRole('link', { name: 'Fixture ' + chosen, exact: true })
            await expect(link).toBeFocused()
            let release!: () => void
            const gate = new Promise<void>((resolve) => {
              release = resolve
            })
            await page.route(
              '**/api/v1/apps',
              async (route) => {
                await gate
                if (outcome === 'denied')
                  return route.fulfill({ status: 403, json: { error: { code: 'DENIED' } } })
                names.length = outcome === 'removed' || outcome === 'moved' ? 11 : 6
                await route.fallback()
              },
              { times: 1 },
            )
            const pending = page.waitForRequest('**/api/v1/apps')
            await page.clock.fastForward(30001)
            await pending
            const outside = page.getByRole('button', { name: 'Open control center' })
            try {
              await expect(link).toBeFocused()
              if (outcome === 'moved') await outside.focus()
            } finally {
              release()
            }
            if (outcome === 'denied') {
              await expect(region.getByText('App list access denied.')).toBeVisible()
              await expect(region.getByRole('link')).toHaveCount(0)
            }
            if (outcome === 'removed' || outcome === 'moved')
              await expect(region.getByText('No matching apps')).toBeVisible()
            else await expect(field).toHaveCount(0)
            const target =
              outcome === 'retained'
                ? link
                : outcome === 'moved'
                  ? outside
                  : outcome === 'removed'
                    ? field
                    : heading
            await expect(target).toBeFocused()
            if (outcome !== 'moved') {
              const bounds = await target.boundingBox()
              const workspace = await page.locator('[data-workspace]').boundingBox()
              const dock = await page.evaluate(
                () =>
                  document.querySelector('[data-dock]')?.getBoundingClientRect().top ?? innerHeight,
              )
              expect(bounds!.y).toBeGreaterThanOrEqual(workspace!.y)
              expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(dock)
            }
            await expect(page).toHaveURL(/\/$/)
          }
        },
      )
    }
  }
}
