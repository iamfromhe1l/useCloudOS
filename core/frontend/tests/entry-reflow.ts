import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, test } from '@playwright/test'

import { preparePage } from './helpers'

async function checkSurface(surface: Locator) {
  await surface.page().evaluate(() => document.fonts.ready)
  expect(
    await surface.evaluate((el) => {
      const box = el.getBoundingClientRect()
      return (
        box.left >= 0 &&
        box.right <= innerWidth &&
        document.documentElement.scrollWidth <= innerWidth &&
        el.scrollWidth <= el.clientWidth
      )
    }),
  ).toBe(true)
}

async function intact(label: Locator) {
  await expect(label).toBeVisible()
  expect(
    await label.evaluate((el) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      while (walker.nextNode()) {
        const node = walker.currentNode
        for (const word of node.textContent!.matchAll(/\S+/g)) {
          range.setStart(node, word.index)
          range.setEnd(node, word.index + word[0].length)
          if (range.getClientRects().length !== 1) return false
        }
      }
      return el.scrollWidth <= el.clientWidth
    }),
  ).toBe(true)
}

export function registerEntryReflowTests() {
  for (const theme of ['light', 'dark']) {
    test('Entry reflow keeps session denial outside the shell ' + theme, async ({ page }, info) => {
      test.skip(info.project.name !== 'compact')
      await preparePage(page, theme)
      await page.setViewportSize({ width: 320, height: 844 })
      await page.addInitScript(() =>
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.fontSize = '200%'
        }),
      )
      const requests: string[] = []
      // Exercise the Core build produced by check. Dev StrictMode cancels and reissues
      // the first session read on mount, before the user can explicitly retry.
      const dist = new URL('../dist/', import.meta.url)
      await page.route('/', (route) =>
        route.fulfill({ path: new URL('index.html', dist).pathname }),
      )
      await page.route(/^https?:\/\/[^/]+\/assets\/[\w.-]+\.(?:js|css|woff2)$/, (route) => {
        const path = new URL(route.request().url()).pathname.slice(1)
        return route.fulfill({ path: new URL(path, dist).pathname })
      })
      // Keep module paths such as /src/shared/api/index.ts out of the API fixture.
      let status = 503
      await page.route('/api/**', (route) => {
        const req = route.request()
        const url = new URL(req.url())
        const request = req.method() + ' ' + url.pathname + url.search
        requests.push(request)
        if (request !== 'GET /api/v1/session') return route.abort()
        return route.fulfill({
          status,
          json: { error: { message: 'Unavailable' } },
        })
      })
      await page.goto('/')
      const gate = page.getByRole('dialog', { name: 'Connection unavailable' })
      const retry = gate.getByRole('button', { name: 'Retry connection' })
      await expect(retry).toBeVisible()
      await checkSurface(gate)
      await intact(gate.locator('#connection-title'))
      await intact(retry)
      await page.keyboard.press('Escape')
      await expect(gate).toBeVisible()
      await expect(page.locator('[data-workspace]')).toHaveCount(0)
      expect(requests).toEqual(['GET /api/v1/session'])
      status = 401
      await retry.press('Enter')
      const heading = page.getByRole('heading', { name: 'Welcome home' })
      await expect(heading).toBeVisible()
      await checkSurface(page.locator('main section'))
      await intact(heading)
      await expect(gate).toHaveCount(0)
      await expect(page.locator('[data-workspace]')).toHaveCount(0)
      await page.getByLabel('Username').focus()
      await page.keyboard.press('Tab')
      await expect(page.getByLabel('Password')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.locator('summary')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByText(/Use the owner credentials/)).toBeVisible()
      expect(requests).toEqual(['GET /api/v1/session', 'GET /api/v1/session'])
    })
    test(
      'Entry reflow keeps control center readings and focus reachable ' + theme,
      async ({ page }, info) => {
        test.skip(info.project.name !== 'compact')
        await preparePage(page, theme)
        await page.goto('/')
        const trigger = page.getByRole('button', { name: 'Open control center' })
        const center = page.getByRole('dialog', { name: 'Control Center' })
        for (const [width, scale] of [
          [320, 200],
          [390, 200],
          [160, 100],
          [195, 100],
        ] as const) {
          await page.setViewportSize({ width, height: scale === 200 ? 844 : 422 })
          await page.evaluate((s) => {
            document.documentElement.style.fontSize = s + '%'
          }, scale)
          await trigger.press('Enter')
          await expect(center.getByText('Responding', { exact: true })).toBeVisible()
          await checkSurface(center)
          for (const text of [
            'Control Center',
            'usecloud-dev',
            'Responding',
            'Theme',
            'Settings',
            'How to install useCloudOS',
          ]) {
            await intact(center.getByText(text, { exact: true }))
          }
          const settings = center.getByRole('button', { name: /Settings/ })
          await settings.focus()
          await expect(settings).toBeInViewport({ ratio: 1 })
          if (width === 320) {
            const result = await new AxeBuilder({ page }).analyze()
            expect(
              result.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')),
            ).toEqual([])
          }
          await page.keyboard.press('Escape')
          await expect(trigger).toBeFocused()
        }
      },
    )
  }
}
