import { chromium, expect, type Locator, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'
import { devices } from './storage-inventory'

const observed_at = '2026-12-29T09:30:00.123456789Z'
const passed = {
  status: 'passed',
  current_verdict: 'passed',
  temperature_c: 37,
  history_warning: true,
  observed_at,
}
async function openHealth(page: Page, theme: 'dark' | 'light', target = 'sda') {
  await preparePage(page, theme)
  const calls: string[] = []
  let health: object = passed
  let code = 200
  let release!: () => void
  const pending = new Promise<void>((done) => {
    release = done
  })
  await page.route('**/api/v1/storage/devices', (r) =>
    r.fulfill({ json: { devices, partial: false, truncated: false } }),
  )
  await page.route('**/api/v1/storage/devices/health*', async (r) => {
    const req = r.request()
    const args = new URL(req.url()).searchParams
    const name = args.get('device')
    expect(req.method()).toBe('GET')
    expect(req.postData()).toBeNull()
    expect(args.size).toBe(1)
    expect(name).toBe(target)
    calls.push(req.url())
    const resultCode = code
    const reading = health
    if (resultCode === 0) await pending
    await r.fulfill({
      status: resultCode || 200,
      json: {
        devices: devices.map((d) =>
          d.name === name ? { ...d, model: 'Replacement SSD', health: reading } : d,
        ),
        partial: false,
        truncated: false,
      },
    })
  })
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Desktop applications' })
    .getByRole('link', { name: 'Settings' })
    .click()
  await page.getByRole('tab', { name: 'Storage', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'View devices' }).press('Enter')
  const panel = page.getByRole('region', { name: 'Drive health' })
  const select = panel.getByRole('combobox', { name: 'Disk' })
  const button = panel.getByRole('button')
  await expect(button).toBeDisabled()
  await expect(select.getByRole('option')).toHaveCount(3)
  await select.selectOption(target)
  await select.press('Tab')
  await expect(button).toBeFocused()
  expect(calls).toHaveLength(0)
  return {
    panel,
    select,
    button,
    calls,
    release,
    respond: (value: object, status = 200) => {
      health = value
      code = status
    },
  }
}
export const zoom = test.extend({
  page: async ({ viewport, baseURL }, runPage) => {
    const ctx = await chromium.launchPersistentContext('', {
      executablePath: process.env.USECLOUD_CHROMIUM,
      channel: 'chromium',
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

async function expectWholeWords(label: Locator) {
  expect(
    await label.evaluate((el) => {
      const text = el.lastChild!
      return [...text.textContent!.matchAll(/\S+/g)].every((word) => {
        const range = document.createRange()
        range.setStart(text, word.index)
        range.setEnd(text, word.index + word[0].length)
        return range.getClientRects().length === 1
      })
    }),
  ).toBe(true)
}

export function registerHealthTest(
  theme: 'dark' | 'light',
  accessible: (page: Page) => Promise<void>,
  capture: (page: Page, state: string, project: string, theme: string) => Promise<void>,
) {
  for (const [mode, runner] of [
    ['root', test],
    ['zoom', zoom],
  ] as const)
    runner('Drive health narrow ' + mode + ' ' + theme, async ({ page }, info) => {
      const width = info.project.name === 'compact' ? 320 : 360
      await page.setViewportSize({ width, height: 844 })
      const { button, panel, respond, calls, select } = await openHealth(page, theme, 'nvme0n1')
      if (mode === 'root')
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
      expect(await page.evaluate(() => innerWidth)).toBe(mode === 'root' ? width : width / 2)
      await page.evaluate(() => document.fonts.ready)
      await button.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await capture(page, 'narrow-' + mode + '-target', info.project.name, theme)
      await expect(select).toBeInViewport({ ratio: 1 })
      await expect(select).toHaveValue('nvme0n1')
      const space = await select.evaluate((el: HTMLSelectElement) => {
        const style = getComputedStyle(el)
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.font = style.font
        const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
        return el.clientWidth - padding - ctx.measureText(el.value).width
      })
      // Reserve room for Chromium's native drop-down indicator.
      expect(space).toBeGreaterThanOrEqual(20)
      await expect(button).toBeFocused()
      respond({ status: 'partial', current_verdict: 'failed', observed_at })
      await button.press('Enter')
      const warning = panel.getByText('Attention needed')
      await warning.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await capture(page, 'narrow-' + mode + '-failure', info.project.name, theme)
      expect(calls).toHaveLength(1)
      const temperature = panel.getByText('Temperature unknown')
      await expect(temperature).toBeVisible()
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      await temperature.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await capture(page, 'narrow-' + mode + '-temperature', info.project.name, theme)
      await expectWholeWords(warning)
      await expectWholeWords(temperature)
    })
  test('Drive health ' + theme, async ({ page }, info) => {
    const { panel, select, button, calls, release, respond } = await openHealth(page, theme)
    async function shot(state: string) {
      await (state === 'root200' ? panel.getByText('Previous warning') : panel).evaluate((e) =>
        e.scrollIntoView({ block: 'center' }),
      )
      expect(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
      await capture(page, 'health-' + state, info.project.name, theme)
    }
    await shot('entry')
    await button.press('Enter')
    await expect(panel.getByText('Current check passed')).toBeVisible()
    await expect(panel.getByText('Previous warning')).toBeVisible()
    await expect(panel.getByText('37 °C')).toBeVisible()
    await expect(panel.getByText('Replacement SSD · sda')).toBeVisible()
    await expect(panel.locator('time')).toHaveAttribute('datetime', observed_at)
    await expect(page.getByRole('heading', { name: 'Home SSD' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Replacement SSD' })).toBeVisible()
    await expect(button).toBeFocused()
    expect(calls).toHaveLength(1)
    await shot('history')
    await accessible(page)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await shot('root200')
    await page.evaluate(() => {
      document.documentElement.style.fontSize = ''
    })
    respond({ status: 'failed', current_verdict: 'failed', observed_at, temperature_c: 0 })
    await button.press('Enter')
    await expect(panel.getByText('Current check failed')).toBeVisible()
    await expect(panel.getByText('History unknown')).toBeVisible()
    await expect(panel.getByText('0 °C')).toBeVisible()
    await shot('failed')
    respond({ status: 'partial', current_verdict: 'failed', observed_at })
    await button.press('Enter')
    await expect(panel.getByText('Attention needed')).toBeVisible()
    await expect(panel.getByText('Partial reading · Current check failed')).toBeVisible()
    await expect(panel.getByText('Temperature unknown')).toBeVisible()
    await shot('partial')
    respond({ status: 'standby', observed_at })
    await button.press('Enter')
    await expect(panel.getByText(/Standby/)).toBeVisible()
    await expect(panel.getByText(/°C|passed|failed/)).toHaveCount(0)
    await shot('standby')
    respond({ status: 'unavailable' })
    await button.press('Enter')
    await expect(panel.getByText('Health unavailable')).toBeVisible()
    await expect(panel.locator('time')).toHaveCount(0)
    await shot('unavailable')
    respond(passed, 0)
    await button.press('Enter')
    await expect.poll(() => calls.length).toBe(6)
    await expect(button).toHaveText('Cancel check')
    await button.press('Enter')
    await expect(panel.getByText('Check cancelled.')).toBeVisible()
    await expect(button).toBeFocused()
    await button.press('Enter')
    await expect.poll(() => calls.length).toBe(7)
    await select.selectOption('nvme0n1')
    release()
    await expect(button).toHaveText('Check health')
    await select.selectOption('sda')
    respond({}, 403)
    await button.press('Enter')
    await expect(page.getByText('Device access denied.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Retry devices' })).toBeFocused()
    await expect(panel).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'Data space (filesystem /data)' })).toBeVisible()
    expect(calls).toHaveLength(8)
  })
  zoom('Drive health browser zoom ' + theme, async ({ page, viewport }, info) => {
    const { button, panel } = await openHealth(page, theme)
    expect(await page.evaluate(() => innerWidth)).toBe(viewport!.width / 2)
    await button.press('Enter')
    const warning = panel.getByText('Previous warning')
    await warning.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await expect(warning).toBeInViewport()
    await page.evaluate(() => document.fonts.ready)
    await expectWholeWords(warning)
    await expect(button).toBeFocused()
    expect(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
    await capture(page, 'health-zoom200', info.project.name, theme)
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await button.focus()
    await expect(button).toBeEnabled()
    await capture(page, 'health-forced200', info.project.name, theme)
  })
}
