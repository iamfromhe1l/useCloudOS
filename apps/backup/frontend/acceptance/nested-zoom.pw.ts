import { chromium, expect, test as base } from '@playwright/test'

import { openSnapshot, prepareBackup } from './nested-fixture'
const test = base.extend({
  page: async ({ viewport, baseURL }, runPage) => {
    const ctx = await chromium.launchPersistentContext('', {
      executablePath: process.env.USECLOUD_CHROMIUM,
      headless: true,
      viewport,
      baseURL,
      locale: 'en-US',
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
      colorScheme: 'dark',
    })
    try {
      const page = ctx.pages()[0]
      await page.goto('chrome://settings/appearance')
      await page
        .locator('select')
        .filter({ has: page.locator('option', { hasText: '200%' }) })
        .first()
        .selectOption({ label: '200%' })
      await runPage(page)
    } finally {
      await ctx.close()
    }
  },
})
for (const theme of ['dark', 'light'] as const)
  test(theme, async ({ page, viewport }, info) => {
    await openSnapshot(page, theme)
    expect(await page.evaluate(() => innerWidth)).toBe(viewport!.width / 2)
    const trigger = page.getByRole('button', { name: 'Restore as a copy: Receipt.pdf' })
    await trigger.press('Enter')
    const region = page.getByRole('region', { name: 'Restore as a copy' })
    await expect(region.getByLabel('Existing Shared folder')).toBeFocused()
    await region.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await page.screenshot({ path: info.outputPath('zoom200.png') })
    expect(await region.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
    await page.route('**/api/apps/files/restore-copy?*', (route) => {
      const params = new URL(route.request().url()).searchParams
      expect(params.get('mode')).toBe('preview')
      return route.fulfill({ json: { source: params.get('source'), target: params.get('target') } })
    })
    await region.getByLabel('Existing Shared folder').fill('Recovered')
    await region.getByRole('button', { name: 'Review copy' }).press('Enter')
    const confirm = region.getByRole('button', { name: 'Confirm and create copy' })
    await confirm.focus()
    await expect(confirm).toBeInViewport()
    expect(await region.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath('confirm-zoom200.png') })
    await page.keyboard.press('Tab')
    await expect(region.getByRole('button', { name: 'Change destination' })).toBeFocused()
    await region.getByRole('button', { name: 'Close copy review' }).press('Enter')
    await expect(trigger).toBeFocused()
  })

for (const theme of ['dark', 'light'] as const) {
  for (const [mode, runner] of [
    ['normal', base],
    ['zoom', test],
  ] as const) {
    runner(`plan identity ${mode} ${theme}`, async ({ page, viewport }, info) => {
      await prepareBackup(page, theme)
      const name = 'Household records'
      const plans = ['annual-2025', 'annual-2026'].map((id) => ({
        id,
        name,
        source: `Documents/Archive/Receipts and contracts/${id}/Statements`,
        latestBackup: {
          kind: 'backup',
          status: 'succeeded',
          snapshot: 'saved',
          time: '2026-11-01T09:00:00Z',
        },
        schedule: { cadence: 'weekly', paused: false, next: '2026-11-08T09:00:00Z' },
      }))
      await page.route('**/api/apps/backup/**', (route) => {
        const url = new URL(route.request().url())
        expect(route.request().method()).toBe('GET')
        expect(url.pathname).toBe('/api/apps/backup/state')
        const plan = plans.find((p) => p.id === url.searchParams.get('plan'))
        return route.fulfill({
          json: url.searchParams.has('plans')
            ? { plans, mediaConfigured: true }
            : { ...plan, sourceKind: 'directory', destination: 'media', jobs: [] },
        })
      })
      await page.goto('/apps/backup')
      expect(await page.evaluate(() => innerWidth)).toBe(
        viewport!.width / (mode === 'zoom' ? 2 : 1),
      )
      const picker = page.getByRole('combobox', { name: 'Backup plan' })
      const value = picker.locator('..').locator('[aria-hidden="true"]').first()
      const check = async (id: string) => {
        await expect(picker).toHaveValue(id)
        await expect(value).toBeVisible()
        await expect(value).toHaveText(name + ' · ' + id)
        expect(
          await value.evaluate(
            (el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
          ),
        ).toBe(true)
      }
      await check('annual-2025')
      await picker.focus()
      await page.keyboard.press('ArrowDown')
      await check('annual-2026')
      await expect(picker).toBeFocused()
      await page.screenshot({ path: info.outputPath('selected-plan.png') })
      if (mode === 'normal') {
        await page.getByRole('button', { name: 'Restore readiness' }).press('Enter')
        const catalog = page.getByRole('region', { name: 'Restore readiness' })
        await expect(
          catalog.getByRole('button', { name: 'Open Household records · annual-2026' }),
        ).toBeVisible()
        await expect(catalog.getByText('Never tested')).toHaveCount(2)
        await page.screenshot({ path: info.outputPath('populated.png') })
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
      }
      await page.emulateMedia({ forcedColors: 'active' })
      await picker.focus()
      await check('annual-2026')
      await page.screenshot({ path: info.outputPath('forced-plan.png') })
    })
  }
}
