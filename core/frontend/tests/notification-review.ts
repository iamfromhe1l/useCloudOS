import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

// Full Chromium settings exercise layout zoom rather than a CSS transform.
const zoom = test.extend({
  page: async ({ baseURL }, runPage) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      executablePath: process.env.USECLOUD_CHROMIUM,
      baseURL,
      reducedMotion: 'reduce',
      timezoneId: 'UTC',
      locale: 'en-US',
    })
    try {
      const page = context.pages()[0]!
      await page.goto('chrome://settings/appearance')
      await page
        .locator('select')
        .filter({ has: page.locator('option', { hasText: '200%' }) })
        .first()
        .selectOption({ label: '200%' })
      await runPage(page)
    } finally {
      await context.close()
    }
  },
})

const archive = 'Weekly archive complete'
const long = 'Folder shared with your household. '.repeat(7) + '[a.*] https://example.invalid/file'
const rows = ['containers', 'backup', 'other'].map((appId, i) => ({
  id: 3 - i,
  appId,
  createdAt: '2026-10-14T18:0' + (4 - i) + ':00Z',
  message: i < 2 ? archive : long,
}))
async function setup(page: Page, theme: string) {
  await preparePage(page, theme)
  const calls: string[] = []
  const writes: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET' && r.url().includes('/api/')) writes.push(r.method())
  })
  const state = { status: 200, rows, gate: undefined as Promise<void> | undefined }
  await page.route('**/api/v1/notifications', async (route) => {
    const req = route.request()
    calls.push(req.method() + ' ' + new URL(req.url()).pathname + new URL(req.url()).search)
    const { status, rows, gate } = state
    await gate
    await route.fulfill({
      status,
      json: status === 200 ? { notifications: rows } : { error: { message: 'private diagnostic' } },
    })
  })
  await page.goto('/')
  const open = page.getByRole('button', { name: 'Open control center' })
  await open.press('Enter')
  const panel = page.getByRole('region', { name: 'Notifications' })
  await expect(panel.getByText(archive)).toHaveCount(2)
  return { panel, state, calls, open, writes }
}
const get = 'GET /api/v1/notifications'
async function check(page: Page) {
  const dialog = page.getByRole('dialog')
  expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
    1,
  )
  const scan = await new AxeBuilder({ page }).analyze()
  expect(
    scan.violations
      .filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))
      .map((v) => v.id),
  ).toEqual([])
}
for (const theme of ['dark', 'light']) {
  test('Notification review ' + theme, async ({ page }, info) => {
    const { panel, state, open, calls, writes } = await setup(page, theme)
    const refresh = panel.getByRole('button', { name: 'Refresh notifications' })
    await panel.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await page.screenshot({ path: info.outputPath('overview.png'), animations: 'disabled' })
    await expect(panel.getByText('Containers', { exact: true })).toBeVisible()
    await expect(panel.getByText('backup', { exact: true })).toBeVisible()
    await expect(panel.locator('time').first()).toHaveAttribute('datetime', rows[0]!.createdAt)
    await check(page)
    await refresh.focus()
    await page.keyboard.press('Tab')
    const select = panel.getByRole('combobox')
    await expect(select).toBeFocused()
    await select.selectOption('backup')
    await expect(panel.getByText(archive)).toHaveCount(1)
    await expect(panel.getByRole('listitem')).toContainText('backup')
    await select.selectOption('')
    await page.keyboard.press('Tab')
    const search = panel.getByRole('searchbox')
    await expect(search).toBeFocused()
    await search.fill('[A.*]')
    await expect(panel.getByRole('listitem')).toHaveCount(1)
    await page.keyboard.press('Tab')
    const toggle = panel.getByRole('button', { name: 'Full message' })
    await expect(toggle).toBeFocused()
    await toggle.press('Enter')
    await expect(panel.getByText(long)).toBeVisible()
    await expect(panel.getByRole('link')).toHaveCount(0)
    await panel.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await page.screenshot({ path: info.outputPath('expanded.png'), animations: 'disabled' })
    await search.fill('missing')
    await expect(panel.getByText(/No matches/)).toBeVisible()
    expect(calls).toEqual([get])
    await page.keyboard.press('Escape')
    await expect(open).toBeFocused()
    state.rows = []
    await open.press('Enter')
    await expect(panel.getByText('No recent system events')).toBeVisible()
    await expect(panel.getByText(archive)).toHaveCount(0)
    state.rows = rows
    await refresh.press('Enter')
    await expect(panel.getByText(archive)).toHaveCount(2)
    await expect(refresh).toBeFocused()
    expect(calls).toEqual([get, get, get])
    expect(writes).toEqual([])
  })
  test('Notification denial and late response ' + theme, async ({ page }, info) => {
    const { panel, state, calls, open } = await setup(page, theme)
    const refresh = panel.getByRole('button', { name: 'Refresh notifications' })
    let release!: () => void
    state.gate = new Promise<void>((r) => {
      release = r
    })
    state.status = 403
    await refresh.press('Enter')
    await expect(panel.getByText(/Loading notifications/)).toBeVisible()
    await expect(panel.getByText(archive)).toHaveCount(0)
    await refresh.press('Enter')
    release()
    const retry = panel.getByRole('button', { name: 'Retry notifications' })
    await expect(retry).toBeFocused()
    await expect(panel.getByText(/private diagnostic|Weekly|backup|Containers/)).toHaveCount(0)
    await panel.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: info.outputPath('denied.png'), animations: 'disabled' })
    state.status = 200
    state.gate = new Promise<void>((r) => {
      release = r
    })
    const started = page.waitForRequest('**/api/v1/notifications')
    await retry.press('Enter')
    await started
    await page.keyboard.press('Escape')
    await expect(open).toBeFocused()
    state.rows = []
    state.gate = undefined
    await open.press('Enter')
    await expect(panel.getByText('No recent system events')).toBeVisible()
    release()
    await expect(panel.getByText(archive)).toHaveCount(0)
    expect(calls).toEqual([get, get, get, get])
  })
  for (const [mode, runner] of [
    ['root', test],
    ['zoom', zoom],
  ] as const) {
    runner('Notification reflow ' + mode + ' ' + theme, async ({ page }, info) => {
      const width = info.project.name === 'compact' ? 320 : 390
      await page.setViewportSize({ width, height: 844 })
      const { panel, calls } = await setup(page, theme)
      if (mode === 'root')
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
      expect(await page.evaluate(() => innerWidth)).toBe(mode === 'root' ? width : width / 2)
      const search = panel.getByRole('searchbox')
      await search.focus()
      await search.fill('shared')
      await search.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: info.outputPath('search.png'), animations: 'disabled' })
      await page.keyboard.press('Tab')
      const full = panel.getByRole('button', { name: 'Full message' })
      await expect(full).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(panel.getByText(long)).toBeVisible()
      await check(page)
      for (const forcedColors of ['none', 'active'] as const) {
        await page.emulateMedia({ forcedColors })
        const less = panel.getByRole('button', { name: 'Show less' })
        await expect(less).toBeInViewport()
        await expect(less).toBeFocused()
        expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
        await page.screenshot({
          path: info.outputPath(forcedColors + '.png'),
          animations: 'disabled',
        })
      }
      expect(calls).toEqual([get])
    })
  }
}

test('Notification session expiry and delayed result', async ({ page }) => {
  await page.clock.install()
  const { panel, state, calls } = await setup(page, 'dark')
  let release!: () => void
  state.gate = new Promise<void>((r) => {
    release = r
  })
  const started = page.waitForRequest('**/api/v1/notifications')
  await panel.getByRole('button', { name: 'Refresh notifications' }).press('Enter')
  await started
  await page.route('**/api/v1/session', (r) =>
    r.fulfill({ status: 401, json: { error: { message: 'expired' } } }),
  )
  const signout = page.waitForResponse('**/api/v1/session')
  await page.clock.fastForward(60001)
  await signout
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  release()
  await expect(panel).toHaveCount(0)
  await expect(page.getByText(archive)).toHaveCount(0)
  expect(calls).toEqual([get, get])
})

test('Notification sources fail closed and account changes start a new list', async ({ page }) => {
  await page.clock.install()
  const { panel, state, calls, open } = await setup(page, 'light')
  const full = panel.getByRole('button', { name: 'Full message' })
  await full.press('Enter')
  await page.route('**/api/v1/session', (r) =>
    r.fulfill({ json: { id: 'second', role: 'user', username: 'second' } }),
  )
  state.rows = [
    { id: 1, appId: 'unlisted-tool', message: 'Second inbox', createdAt: 'unavailable' },
    { id: 2, appId: '', message: 'No source', createdAt: rows[0]!.createdAt },
  ]
  const launch = page.waitForEvent('framenavigated', (f) => f === page.mainFrame())
  await page.clock.fastForward(60001)
  await launch
  await open.press('Enter')
  await expect(panel.getByText('Second inbox')).toBeVisible()
  await expect(panel.getByText('Unknown source', { exact: true })).toBeVisible()
  await expect(panel.getByText('unlisted-tool', { exact: true })).toBeVisible()
  await expect(panel.getByText('Time unknown')).toBeVisible()
  await expect(panel.getByText(archive)).toHaveCount(0)
  await expect(panel.getByText(long)).toHaveCount(0)
  expect(calls).toEqual([get, get])
})
