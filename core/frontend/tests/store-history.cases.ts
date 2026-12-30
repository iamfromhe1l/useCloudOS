import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, type Page, test } from '@playwright/test'

import { exact, pin, setup, version } from './store-release-fixture'

const endpoint = '**/api/v1/store/releases/**/history/**'
function report(head: number, start = head, revoked = false) {
  const events = Array.from({ length: Math.min(20, start + 1) }, (_, i) => {
    const n = start - i
    const row = {
      revision: String(n),
      at: '2026-01-' + String(n + 1).padStart(2, '0') + 'T12:30:00Z',
    }
    return revoked && n === head
      ? { ...row, action: 'revoked' }
      : {
          ...row,
          action: n ? 'renewed' : 'approved',
          expires: 2036 + n + '-01-01T00:00:00.000001Z',
        }
  })
  return {
    app: pin.app,
    version,
    revision: String(head),
    events,
    ...(start >= 20 ? { nextBefore: String(start - 19) } : {}),
  }
}
async function open(page: Page, theme: string, head = 2) {
  const fixture = await setup(page, theme)
  fixture.state.items = [
    {
      ...pin,
      revision: String(head),
      expires: head === 2 ? pin.expires : undefined,
      status: head === 2 ? 'recorded' : 'revoked',
    },
  ]
  await fixture.select()
  await expect(fixture.button('Decision history')).toBeVisible()
  return fixture
}
async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  const dialog = page.getByRole('dialog')
  expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
  await page.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
}
async function audit(page: Page) {
  const result = await new AxeBuilder({ page }).include('[role=dialog]').analyze()
  expect(result.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual(
    [],
  )
}
export function registerHistoryTests() {
  for (const theme of ['dark', 'light']) {
    test('Decision history manual disclosure ' + theme, async ({ page }) => {
      const reads: string[] = []
      page.on('request', (r) => {
        if (r.url().includes('/history/')) reads.push(r.method() + ' ' + new URL(r.url()).pathname)
      })
      const { button } = await open(page, theme)
      await page.route(endpoint, (r) => r.fulfill({ json: report(2) }))
      expect(reads).toEqual([])
      await button('Decision history').press('Enter')
      await expect(page.getByText('Approved', { exact: true })).toBeVisible()
      await expect(button('Hide history')).toBeFocused()
      await expect(page.getByText('Signature not checked')).toBeVisible()
      await shot(page, theme + '-history')
      await audit(page)
      await button('Hide history').press('Space')
      await expect(button('Decision history')).toBeFocused()
      await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(0)
      expect(reads).toEqual(['GET ' + exact + '/history/2'])
      await page.keyboard.press('Escape')
      await expect(button('Review releases')).toBeFocused()
    })
    test('Decision history reflow ' + theme, async ({ page, baseURL }, info) => {
      const viewport = { width: 320, height: 844 }
      const ctx =
        info.project.name === 'desktop'
          ? await chromium.launchPersistentContext('', {
              channel: 'chromium',
              executablePath: process.env.USECLOUD_CHROMIUM,
              baseURL,
              viewport,
              reducedMotion: 'reduce',
              locale: 'en-US',
              timezoneId: 'UTC',
            })
          : null
      try {
        const p = ctx?.pages()[0] ?? page
        if (ctx) {
          await p.goto('chrome://settings/appearance')
          await p
            .locator('select')
            .filter({ has: p.locator('option', { hasText: '200%' }) })
            .first()
            .selectOption({ label: '200%' })
        } else await p.setViewportSize(viewport)
        const { button } = await open(p, theme)
        if (!ctx)
          await p.evaluate(() => {
            document.documentElement.style.fontSize = '200%'
          })
        else expect(await p.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
        await p.route(endpoint, (r) => r.fulfill({ json: report(2) }))
        await button('Decision history').press('Enter')
        await expect(p.getByText('Approved', { exact: true })).toBeVisible()
        await expect(button('Hide history')).toBeFocused()
        await shot(p, theme + '-scale')
        for (const text of ['Approved', 'Renewed']) {
          const lines = await p
            .getByText(text, { exact: true })
            .first()
            .evaluate((node) => {
              const range = document.createRange()
              range.selectNodeContents(node)
              return range.getClientRects().length
            })
          expect(lines).toBe(1)
        }
        await audit(p)
        await p.emulateMedia({ forcedColors: 'active' })
        await shot(p, theme + '-forced')
        await button('Hide history').press('Enter')
        await expect(button('Decision history')).toBeFocused()
      } finally {
        await ctx?.close()
      }
    })
  }
  test('Decision history exact older page and no partial on failure', async ({ page }) => {
    const { button } = await open(page, 'dark', 21)
    const urls: string[] = []
    await page.route(endpoint, (r) => {
      const url = new URL(r.request().url())
      urls.push(url.pathname + url.search)
      const older = url.pathname.endsWith('/before/2')
      return r.fulfill({
        status: urls.length === 4 ? 503 : 200,
        json: report(21, older ? 1 : 21, true),
      })
    })
    const rows = page.getByRole('region', { name: 'Decision history' }).getByRole('listitem')
    for (const ok of [true, false]) {
      await button('Decision history').press('Enter')
      await expect(rows).toHaveCount(20)
      await expect(rows.first()).toContainText('Revoked')
      await shot(page, 'revoked')
      await button('Older decisions').press('Enter')
      await expect(rows).toHaveCount(ok ? 2 : 0)
      if (ok) {
        await expect(rows.last()).toContainText('Approved')
        await expect(button('Hide history')).toBeFocused()
        await shot(page, 'older')
        await button('Hide history').click()
      } else {
        await expect(page.getByText(/History unavailable/)).toBeVisible()
        await shot(page, 'unavailable')
      }
    }
    const url = exact + '/history/21'
    expect(urls).toEqual([url, url + '/before/2', url, url + '/before/2'])
  })
  test('Decision history denial, stale release and malformed replies', async ({ page }) => {
    const { button, state, requests } = await open(page, 'light')
    for (const json of [
      { ...report(2), events: [] },
      { ...report(2), actor: 'untrusted' },
      { ...report(2), revision: '3' },
    ]) {
      await page.route(endpoint, (r) => r.fulfill({ json }), { times: 1 })
      await button('Decision history').press('Enter')
      await expect(page.getByText(/History unavailable/)).toBeVisible()
      await expect(page.getByText('untrusted')).toHaveCount(0)
      await button('Hide history').click()
    }
    await page.route(endpoint, (r) => r.fulfill({ status: 409, json: report(2) }))
    await button('Decision history').click()
    await expect(page.getByText(/Release changed/)).toBeVisible()
    await expect(button('Revoke')).toHaveCount(0)
    await shot(page, 'stale')
    state.items = []
    await button('Refresh').click()
    await expect(page.getByText('No decision history.')).toBeVisible()
    await expect(button('Decision history')).toHaveCount(0)
    expect(requests.at(-1)).toBe('GET ' + exact)
  })
  for (const status of [401, 403])
    test('Decision history denied ' + status, async ({ page }) => {
      const { button } = await open(page, 'dark')
      await page.route(endpoint, (r) => r.fulfill({ status, json: report(2) }))
      await button('Decision history').click()
      await expect(page.getByText(/Sign in again as/)).toBeVisible()
      await expect(page.getByText('Approval recorded')).toHaveCount(0)
      await expect(button('Revoke')).toHaveCount(0)
    })
  for (const mode of ['cancel', 'close', 'switch', 'session'])
    test('Decision history ignores late reply on ' + mode, async ({ page }) => {
      const { button, state } = await open(page, 'dark')
      let release!: () => void
      const held = new Promise<void>((r) => {
        release = r
      })
      await page.route(endpoint, async (r) => {
        await held
        await r.fulfill({ json: report(2) })
      })
      const sent = page.waitForRequest(endpoint)
      await button('Decision history').press('Enter')
      await sent
      const aborted = page.waitForEvent('requestfailed', (r) => r.url().includes('/history/'))
      if (mode === 'close') await page.keyboard.press('Escape')
      if (mode === 'cancel') await button('Cancel history').press('Space')
      if (mode === 'switch') {
        await button('Back').click()
        await page.getByLabel('App ID', { exact: true }).fill('books')
        await page.getByLabel('Exact version').fill('1.0.0')
        await page.route('**/releases/books/1.0.0', (r) =>
          r.fulfill({ json: { partial: false, items: [] } }),
        )
        await button('Find release').click()
        await expect(page.getByText('No decision history.')).toBeVisible()
      }
      if (mode === 'session') {
        state.id = 'another-admin'
        await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
        await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
        await expect(page.getByRole('dialog')).toHaveCount(0)
      }
      await aborted
      release()
      await expect(page.getByText('Approved', { exact: true })).toHaveCount(0)
      if (mode === 'cancel') await expect(button('Decision history')).toBeFocused()
    })
}
