import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

type Evidence = (page: Page, project: string, theme: string, state: string) => Promise<void>
const sample = {
  status: 'observed',
  flags: ['OB', 'LB', 'DISCHRG'],
  observedAt: '2026-10-14T20:43:00Z',
  chargePercent: 18,
  runtimeSeconds: 480,
}
async function fixture(page: Page, theme: string, role = 'admin') {
  await preparePage(page, theme)
  const session = { id: 'fixture', username: 'Test', role }
  await page.route('**/api/v1/session', (r) => r.fulfill({ json: session }))
  const state = {
    session,
    requests: 0,
    body: sample as object,
    code: 200,
    hold: undefined as Promise<void> | undefined,
  }
  await page.route('**/api/v1/system/ups*', async (r) => {
    const req = r.request()
    expect(req.method()).toBe('GET')
    expect(req.postData()).toBeNull()
    expect(req.url()).toBe(new URL('/api/v1/system/ups', page.url()).href)
    const { body, code, hold } = state
    state.requests++
    await hold
    await r.fulfill({ json: body, status: code })
  })
  const panel = page.getByRole('region', { name: 'Backup power' })
  return { state, panel, button: panel.getByRole('button') }
}
export function registerPowerTests(evidence: Evidence) {
  for (const theme of ['light', 'dark']) {
    test('Backup power manual snapshots ' + theme, async ({ page }, info) => {
      const { state, panel, button } = await fixture(page, theme)
      await page.goto('/settings?section=system')
      await expect(page.getByText('Your cloud device')).toBeVisible()
      await expect(button).toHaveText('Check UPS')
      await evidence(page, info.project.name, theme, 'power-idle')
      const refresh = page.getByRole('button', { name: 'Refresh', exact: true })
      await refresh.press('Enter')
      await expect(refresh).not.toHaveAttribute('aria-disabled', 'true')
      expect(state.requests).toBe(0)
      await button.press('Enter')
      await expect(panel.getByText('On battery')).toBeVisible()
      await expect(panel.getByText('Low battery')).toBeVisible()
      await expect(panel.getByText('Discharging')).toBeVisible()
      await expect(panel.getByText('8 min')).toBeVisible()
      await expect(panel.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '18')
      await expect(button).toBeFocused()
      await panel.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await evidence(page, info.project.name, theme, 'power-battery')
      state.body = {
        ...sample,
        flags: ['OL', 'RB', 'LB', 'CHRG'],
        chargePercent: 0,
        runtimeSeconds: 0,
      }
      await button.press('Enter')
      for (const label of [
        'Mains input',
        'Replace battery',
        'Low battery',
        'Charging',
        '0%',
        '0 s',
      ])
        await expect(panel.getByText(label, { exact: true })).toBeVisible()
      await panel.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await evidence(page, info.project.name, theme, 'power-warnings')
      state.body = { status: 'unknown', flags: ['LB', 'RB'], observedAt: sample.observedAt }
      await button.press('Enter')
      await expect(panel.getByText('Input unknown')).toBeVisible()
      await expect(panel.locator('time')).toHaveAttribute('datetime', sample.observedAt)
      await expect(panel.getByText('Mains input')).toHaveCount(0)
      await expect(panel.getByText('Replace battery')).toBeVisible()
      await expect(panel.getByText('Battery charge')).toHaveCount(0)
      await expect(panel.getByText('0 s')).toHaveCount(0)
      await panel.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await evidence(page, info.project.name, theme, 'power-unknown')
      state.body = { status: 'stale' }
      await button.press('Enter')
      await expect(panel.getByText('Reading out of date.')).toBeVisible()
      await expect(panel.locator('time')).toHaveCount(0)
      await expect(panel.getByRole('progressbar')).toHaveCount(0)
      await expect(panel.getByText('Mains input')).toHaveCount(0)
      state.body = {
        status: 'observed',
        observedAt: sample.observedAt,
        flags: ['OL', 'FSD', 'OFF', 'ALARM', 'OVER', 'BYPASS'],
      }
      await button.press('Enter')
      for (const label of [
        'Forced shutdown signal',
        'Output off',
        'UPS alarm',
        'Overload',
        'Bypass active',
        'Mains input',
      ])
        await expect(panel.getByText(label)).toBeVisible()
      await expect(panel.getByText('Unknown', { exact: true })).toHaveCount(2)
      state.code = 403
      await button.press('Enter')
      await expect(panel.getByText('UPS access denied.')).toBeVisible()
      await expect(panel.getByText('UPS alarm')).toHaveCount(0)
      await expect(button).toBeFocused()
      expect(state.requests).toBe(6)
      await page.setViewportSize({ width: 320, height: 844 })
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%'
      })
      state.code = 200
      state.body = sample
      await button.press('Enter')
      const discharge = panel.getByText('Discharging')
      await expect(discharge).toBeVisible()
      expect(
        await discharge.evaluate((el) => {
          const range = document.createRange()
          range.selectNodeContents(el.lastChild!)
          return range.getClientRects().length
        }),
      ).toBe(1)
      expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
    })
  }
  test('Backup power cancels a pending check independently of device info', async ({ page }) => {
    const { state, panel, button } = await fixture(page, 'dark')
    let release!: () => void
    state.hold = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/api/v1/system/info', async (r) => {
      await state.hold
      await r.fulfill({ status: 503, json: {} })
    })
    await page.goto('/settings')
    await page.getByRole('tab', { name: 'Device info', exact: true }).press('Enter')
    await expect(page.getByText('Reading device information…')).toBeVisible()
    await button.press('Enter')
    await expect.poll(() => state.requests).toBe(1)
    await expect(button).toHaveText('Cancel')
    await button.press('Enter')
    release()
    await expect(page.getByText('Device information unavailable')).toBeVisible()
    await expect(panel.getByText('Check cancelled.')).toBeVisible()
    await expect(panel.locator('time')).toHaveCount(0)
    await button.press('Enter')
    await expect(panel.getByText('On battery')).toBeVisible()
    // A route request can precede the Radix panel commit. Confirm departure
    // before sending the return keypress to the previously selected tab.
    const appearance = page.getByRole('tab', { name: 'Appearance', exact: true })
    const device = page.getByRole('tab', { name: 'Device info', exact: true })
    await appearance.press('Enter')
    await expect(appearance).toHaveAttribute('aria-selected', 'true')
    await expect(page).toHaveURL(/section=appearance$/)
    await expect(page.getByRole('tabpanel', { name: 'Appearance' })).toBeVisible()
    await expect(
      page.getByRole('region', { name: 'Backup power', includeHidden: true }),
    ).toHaveCount(0)
    await device.press('Enter')
    await expect(device).toHaveAttribute('aria-selected', 'true')
    await expect(page).toHaveURL(/section=system$/)
    await expect(page.getByRole('tabpanel', { name: 'Device info' })).toBeVisible()
    await expect(panel.locator('time')).toHaveCount(0)
    await expect(panel.getByText(/No live monitoring/)).toBeVisible()
    expect(state.requests).toBe(2)
  })
  test('Backup power clears on revoked session', async ({ page }) => {
    const { state, panel, button } = await fixture(page, 'dark')
    await page.goto('/settings?section=system')
    await button.press('Enter')
    await expect(panel.getByText('Low battery')).toBeVisible()
    state.session.role = 'user'
    const refetch = page.waitForResponse('**/api/v1/session')
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await refetch
    await expect(panel).toHaveCount(0)
    expect(state.requests).toBe(1)
  })
  test('Backup power stays unavailable to members', async ({ page }) => {
    const { state, panel } = await fixture(page, 'dark', 'user')
    await page.goto('/settings?section=system')
    await expect(page.getByText('Your cloud device')).toBeVisible()
    await expect(panel).toHaveCount(0)
    expect(state.requests).toBe(0)
  })
}
