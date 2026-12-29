import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { openJellyfin } from './store-jellyfin.cases'
import { openPaperless } from './store-paperless.cases'
import { openSyncthing } from './store-syncthing.cases'

const report = {
  observedAt: '2025-03-21T10:00:00Z',
  databaseBuiltAt: '2025-03-20T12:00:00Z',
  incomplete: true,
  packageCount: 314,
  matchCount: 14,
  severity: { critical: 2, high: 8, medium: 2, low: 1, negligible: 0, unknown: 1 },
  fix: { fixed: 7, notFixed: 4, wontFix: 1, unknown: 2 },
}
export function registerSupply() {
  for (const theme of ['dark', 'light']) {
    test('Image report by service ' + theme, async ({ page }, info) => {
      const { state, trigger, dialog, unexpected } = await openPaperless(page, theme)
      const m = state.body.metadata
      const calls: string[] = []
      const zero = {
        ...report,
        matchCount: 0,
        severity: {
          ...report.severity,
          critical: 0,
          high: 0,
          medium: 0,
          low: 0,
          negligible: 0,
          unknown: 0,
        },
        fix: { fixed: 0, notFixed: 0, wontFix: 0, unknown: 0 },
      }
      let status = 200
      await page.route('**/api/v1/store/candidates/paperless/evidence/*', (r) => {
        const req = r.request()
        expect(req.method()).toBe('GET')
        expect(req.postData()).toBeNull()
        const service = req.url().split('/').pop() as 'webserver' | 'db' | 'broker'
        calls.push(service)
        const common = {
          app: 'paperless',
          service,
          version: m.release,
          revision: m.revision,
          platform: m.platform,
          manifestDigest: m[service].manifestDigest,
          origin: 'unproven',
          sbomLink: 'matched',
        }
        return r.fulfill({
          status,
          json:
            service === 'broker'
              ? { ...common, status: 'unknown' }
              : {
                  ...common,
                  status: service === 'db' ? 'stale' : 'available',
                  report: service === 'db' ? report : zero,
                },
        })
      })
      await trigger.press('Enter')
      const card = dialog.getByRole('region', { name: 'Components and known risks' })
      const button = card.getByRole('button')
      await expect(button).toBeVisible()
      expect(calls).toEqual([])
      await button.press('Enter')
      await expect(card.getByText('314')).toBeVisible()
      await expect(card.getByText('Incomplete coverage')).toBeVisible()
      await expect(card.getByText(/Zero matches do not establish safety/)).toBeVisible()
      await expect(card.getByText(/Publisher unverified/)).toBeVisible()
      await expect(button).toBeFocused()
      await card.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: info.outputPath('available.png'), animations: 'disabled' })
      expect(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
      const details = card.locator('summary')
      await details.press('Enter')
      await expect(card.getByText(report.databaseBuiltAt)).toBeVisible()
      expect(
        (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
          ['critical', 'serious'].includes(v.impact ?? ''),
        ),
      ).toEqual([])
      const select = card.getByLabel('Service image')
      await select.selectOption('db')
      await expect(card.getByText('314')).toHaveCount(0)
      expect(calls).toEqual(['webserver'])
      await button.press('Enter')
      await expect(card.getByText('Historical counts')).toBeVisible()
      await expect(card.getByText('Incomplete coverage')).toBeVisible()
      await expect(card.getByText(/Fix known for 7/)).toBeVisible()
      await select.selectOption('broker')
      await button.press('Enter')
      await expect(card.getByText(/counts unknown/)).toBeVisible()
      await card.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: info.outputPath('unknown.png'), animations: 'disabled' })
      await expect(card.getByText('314')).toHaveCount(0)
      status = theme === 'dark' ? 403 : 401
      await button.press('Enter')
      await expect(dialog.getByText('Administrator access required.')).toBeVisible()
      await expect(card).toHaveCount(0)
      await page.screenshot({ path: info.outputPath('denied.png'), animations: 'disabled' })
      await expect(dialog.getByRole('heading')).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      expect(calls).toEqual(['webserver', 'db', 'broker', 'broker'])
      expect(unexpected).toEqual([])
    })
  }
  for (const [app, open] of [
    ['jellyfin', openJellyfin],
    ['syncthing', openSyncthing],
  ] as const) {
    test('Image report fail closed ' + app, async ({ page }, info) => {
      const { state, dialog, trigger, unexpected } = await open(page, 'dark')
      const m = state.body.metadata
      const common = {
        app,
        service: 'main',
        version: m.release,
        revision: m.revision,
        platform: m.platform,
        manifestDigest: m.manifestDigest,
        origin: 'unproven',
        sbomLink: 'matched',
        status: 'available',
      }
      let response: object = { ...common, report }
      let release!: () => void
      const pending = new Promise<void>((done) => {
        release = done
      })
      let delay = false
      let requests = 0
      await page.route('**/api/v1/store/candidates/' + app + '/evidence/main', async (r) => {
        requests++
        if (delay) await pending
        await r.fulfill({ json: response })
      })
      await trigger.press('Enter')
      const card = dialog.getByRole('region', { name: 'Components and known risks' })
      const button = card.getByRole('button')
      const invalidReports =
        app === 'jellyfin'
          ? [{ incomplete: false }, { packageCount: 0 }, { matchCount: 0 }]
          : [
              { packageCount: 4097 },
              { observedAt: '2025-03-25T12:00:00.000000001Z' },
              { matchCount: 0 },
            ]
      for (const invalid of invalidReports) {
        response = { ...common, report }
        await button.press('Enter')
        await expect(card.getByText('314')).toBeVisible()
        response = { ...common, report: { ...report, ...invalid } }
        await button.press('Enter')
        await expect(card.getByText(/Report unavailable/)).toBeVisible()
        await expect(card.getByText(/314|4097|Fix known/)).toHaveCount(0)
      }
      await card.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: info.outputPath('invalid.png'), animations: 'disabled' })
      response = { ...common, platform: 'linux/arm64', report }
      await button.press('Enter')
      await expect.poll(() => requests).toBe(7)
      await expect(card.getByText(/Report unavailable/)).toBeVisible()
      response = { ...common, report }
      delay = true
      await button.press('Enter')
      await expect.poll(() => requests).toBe(8)
      await expect(button).toHaveText('Cancel')
      await card.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: info.outputPath('pending.png'), animations: 'disabled' })
      await button.press('Enter')
      release()
      await expect(button).toHaveText('View report')
      await dialog.getByRole('button', { name: 'Check again' }).press('Enter')
      await expect(card.getByRole('button')).toHaveText('View report')
      await expect(card.getByText('314')).toHaveCount(0)
      expect(requests).toBe(8)
      expect(unexpected).toEqual([])
    })
  }

  test('Image report clears on service switch and revocation', async ({ page }) => {
    const { trigger, dialog, state } = await openPaperless(page, 'dark')
    const m = state.body.metadata
    let release!: () => void
    const hold = new Promise<void>((done) => {
      release = done
    })
    let calls = 0
    await page.route('**/api/v1/store/candidates/paperless/evidence/*', async (route) => {
      const service = route.request().url().endsWith('/db') ? 'db' : 'webserver'
      const pending = ++calls === 1
      if (pending) await hold
      await route.fulfill({
        json: {
          app: 'paperless',
          service,
          version: m.release,
          revision: m.revision,
          platform: m.platform,
          manifestDigest: m[service].manifestDigest,
          origin: 'unproven',
          ...(pending
            ? { status: 'available', sbomLink: 'matched', report }
            : { status: 'unknown', sbomLink: 'unknown' }),
        },
      })
    })
    await trigger.press('Enter')
    const card = dialog.getByRole('region', { name: 'Components and known risks' })
    const button = card.getByRole('button')
    await button.press('Enter')
    await expect.poll(() => calls).toBe(1)
    await card.getByLabel('Service image').selectOption('db')
    await expect(button).toHaveText('View report')
    await button.press('Enter')
    await expect(card.getByText(/No linked report/)).toBeVisible()
    release()
    state.role = 'user'
    const refetch = page.waitForResponse('**/api/v1/session')
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await refetch
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(new URL('/', page.url()).href)
    expect(calls).toBe(2)
  })
}
