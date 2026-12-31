import { chromium, expect, type TestInfo } from '@playwright/test'

import { prepareBackup } from './nested-fixture'

export async function checkReadinessFocus(
  baseURL: string | undefined,
  info: TestInfo,
  theme: 'light' | 'dark',
  narrow: boolean,
) {
  const zoom = narrow && info.project.name === 'compact'
  const ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.USECLOUD_CHROMIUM,
    headless: true,
    baseURL,
    reducedMotion: 'reduce',
    viewport: narrow ? { width: 320, height: 844 } : info.project.use.viewport!,
  })
  try {
    const page = ctx.pages()[0]!
    if (zoom) {
      await page.goto('chrome://settings/appearance')
      await page
        .locator('select')
        .filter({ has: page.locator('option', { hasText: '200%' }) })
        .first()
        .selectOption({ label: '200%' })
    }
    await prepareBackup(page, theme)
    await page.clock.install()
    const plan = {
      id: 'b',
      name: 'Records',
      source: 'docs',
      latestBackup: {
        kind: 'backup',
        status: 'succeeded',
        snapshot: 'a'.repeat(64),
        time: '2026-10-12T06:00:00Z',
      },
      protection: {},
    }
    let status = 200
    let empty = false
    const unexpected: string[] = []
    await page.route('**/api/apps/**', (r) => {
      const u = new URL(r.request().url())
      if (r.request().method() === 'GET' && u.pathname === '/api/apps/backup/state') {
        if (u.search === '?plans=1')
          return r.fulfill({ status, json: { plans: empty ? [] : [plan] } })
        if (u.search === '?plan=b') return r.fulfill({ json: { source: 'docs', jobs: [] } })
      }
      unexpected.push(r.request().url())
      return r.abort()
    })
    await page.goto('/apps/backup')
    if (zoom) expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
    if (narrow && !zoom)
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
    const entry = page.getByRole('button', { name: 'Restore readiness' })
    await entry.press('Enter')
    const panel = page.getByRole('region', { name: 'Restore readiness' })
    const filter = panel.getByRole('button', { name: /Needs review/ })
    await filter.press('Enter')
    const details = panel.getByText('Version details')
    await details.press('Enter')
    await page.keyboard.press('Tab')
    const review = panel.getByRole('button', { name: 'Review version' })
    await expect(review).toBeFocused()
    status = 503
    await page.clock.fastForward(3100)
    await expect(panel.getByText('Last known', { exact: true })).toBeVisible()
    await expect(review).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('stale.png') })
    const heading = panel.getByRole('heading', { name: 'Restore readiness' })
    await expect(heading).toBeFocused()
    await expect(heading).toBeInViewport({ ratio: 1 })
    await expect(panel.getByRole('button', { name: 'Open Records' })).toBeDisabled()
    let resume!: () => void
    const held = new Promise<void>((resolve) => {
      resume = resolve
    })
    await page.route(
      '**/state?plans=1',
      async (route) => {
        await held
        await route.fallback()
      },
      { times: 1 },
    )
    const waiting = page.waitForRequest('**/state?plans=1')
    status = 200
    await page.clock.fastForward(3100)
    await waiting
    try {
      await entry.focus()
    } finally {
      resume()
    }
    await expect(filter).toBeVisible()
    await expect(entry).toBeFocused()
    for (const action of [filter, panel.getByRole('button', { name: 'Open Records' })]) {
      await action.focus()
      await expect(action).toBeFocused()
      status = 503
      await page.clock.fastForward(3100)
      await expect(heading).toBeFocused()
      status = 200
      await page.clock.fastForward(3100)
      await expect(filter).toBeVisible()
      await page.keyboard.press('Tab')
      await expect(filter).toBeFocused()
    }
    await details.press('Enter')
    await page.keyboard.press('Tab')
    await expect(review).toBeFocused()
    empty = true
    await page.clock.fastForward(3100)
    await expect(page.getByRole('heading', { name: 'Set up Backup' })).toBeFocused()
    await expect(panel).toHaveCount(0)
    expect(unexpected).toEqual([])
  } finally {
    await ctx.close()
  }
}
