import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'
import { zoom } from './storage-health'
import { serveStorageBuild } from './storage-production'

const GB = 1024 ** 3
const path = '/api/v1/storage/filesystems'
function response(second = false) {
  const system = {
    mount_point: '/',
    filesystem: 'ext4',
    mount_mode: 'read-write',
    total_bytes: 64 * GB,
    used_bytes: 18 * GB,
    available_bytes: 42 * GB,
    usage_percent: 28.1,
  }
  const data = {
    mount_point: '/data',
    filesystem: 'ext4',
    mount_mode: second ? 'read-only' : 'read-write',
    root_mount_relation: 'different',
    total_bytes: 128 * GB,
    used_bytes: (second ? 98 : 96) * GB,
    available_bytes: (second ? 27 : 30) * GB,
    usage_percent: second ? 76.6 : 75,
  }
  return { filesystems: second ? [data, system] : [system, data] }
}

async function open(page: Page, theme: string) {
  await preparePage(page, theme)
  await serveStorageBuild(page)
  let code = 200
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  const calls: string[] = []
  await page.route('**' + path, async (r) => {
    const req = r.request()
    calls.push(req.method())
    const status = code
    if (!status) await hold
    await r.fulfill({ status: status || 200, json: response(calls.length >= 3) })
  })
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Desktop applications' })
    .getByRole('link', { name: 'Settings' })
    .click()
  const storage = page.getByRole('tab', { name: 'Storage', exact: true })
  await storage.press('Enter')
  const panel = page.getByRole('region', { name: 'Compare space' })
  const button = (name: string) => panel.getByRole('button', { name, exact: true })
  await expect(page.getByRole('textbox', { name: 'Transfer size (GB)' })).toBeVisible()
  await expect(button('Save first reading')).toBeVisible()
  const unexpected: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (
      url.pathname.startsWith('/api/') &&
      (request.method() !== 'GET' ||
        (url.pathname.startsWith('/api/v1/storage/') && url.pathname !== path))
    )
      unexpected.push(request.method() + ' ' + url.pathname)
  })
  const initial = calls.length
  return {
    panel,
    storage,
    button,
    requests: () => [...calls.slice(initial), ...unexpected],
    respond: (n: number) => {
      code = n
    },
    release,
  }
}

export function registerComparison(
  theme: string,
  accessible: (page: Page) => Promise<void>,
  capture: (page: Page, state: string, project: string, theme: string) => Promise<void>,
) {
  async function pair(page: Page, mode: string) {
    const { button, panel, requests } = await open(page, theme)
    const estimate = page.getByRole('textbox', { name: 'Transfer size (GB)' })
    await estimate.fill('10')
    await expect(page.getByText('20 GB would remain before overhead.')).toBeVisible()
    await button('Save first reading').focus()
    const shot = async (state: string) => {
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await capture(page, 'comparison-' + state, mode, theme)
    }
    await panel.evaluate((el) => el.scrollIntoView({ block: 'end' }))
    await shot('start')
    expect(requests()).toEqual([])
    await page.keyboard.press('Enter')
    await expect(button('Compare now')).toBeFocused()
    expect(requests()).toEqual(['GET'])
    await page.clock.setFixedTime(new Date('2026-10-14T20:53:00Z'))
    await page.keyboard.press('Enter')
    await expect(button('Start over')).toBeFocused()
    const data = panel.getByRole('group', { name: 'Data · /data' })
    await expect(data).toContainText('Read-write → Read-only')
    await expect(data.getByText('+2.0 GB')).toBeVisible()
    await expect(data.getByText('−3.0 GB')).toBeVisible()
    await expect(panel.getByRole('group', { name: 'System · /' }).getByText('0 B')).toHaveCount(2)
    await expect(panel.locator('time')).toHaveCount(2)
    await expect(panel.locator('time').last()).toHaveAttribute(
      'datetime',
      '2026-10-14T20:53:00.000Z',
    )
    await expect(page.getByText('20 GB would remain before overhead.')).toBeVisible()
    await panel.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await shot('pair')
    await expect(panel.getByText('Access: Read-write → Read-only')).toBeVisible()
    await accessible(page)
    if (mode === 'zoom' || mode === 'root') {
      await data.evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await shot('data')
      await page.emulateMedia({
        forcedColors: 'active',
        reducedMotion: 'reduce',
        colorScheme: theme === 'dark' ? 'dark' : 'light',
      })
      await data.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await shot('forced')
    }
    await button('Start over').press('Enter')
    await expect(button('Save first reading')).toBeFocused()
    await expect(panel.locator('time')).toHaveCount(0)
    expect(requests()).toEqual(['GET', 'GET'])
  }
  test('Compare space at 320 px in ' + theme, async ({ page }, info) => {
    test.skip(info.project.name !== 'compact')
    await page.setViewportSize({ width: 320, height: 844 })
    await pair(page, 'small')
  })
  test('Compare space manually in ' + theme, async ({ page }, info) =>
    pair(page, info.project.name),
  )
  zoom('Compare space with 200% browser zoom in ' + theme, async ({ page }, info) => {
    test.skip(info.project.name !== 'compact')
    await page.setViewportSize({ width: 320, height: 844 })
    await pair(page, 'zoom')
    expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
  })
  test('Compare space with 200% root text in ' + theme, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop')
    await page.setViewportSize({ width: 320, height: 844 })
    await page.addInitScript(() =>
      document.addEventListener('DOMContentLoaded', () =>
        document.documentElement.style.setProperty('font-size', '200%', 'important'),
      ),
    )
    await pair(page, 'root')
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(
      '32px',
    )
  })
  test('Compare space clears denied access and isolates Refresh in ' + theme, async ({ page }) => {
    const { button, panel, requests, respond, release, storage } = await open(page, theme)
    await button('Save first reading').press('Enter')
    await expect(button('Compare now')).toBeVisible()
    await page.getByRole('button', { name: 'Refresh', exact: true }).press('Enter')
    await expect.poll(requests).toEqual(['GET', 'GET'])
    await expect(panel.locator('time')).toHaveCount(1)
    respond(0)
    await button('Compare now').press('Enter')
    await expect.poll(requests).toHaveLength(3)
    await expect(button('Cancel')).toBeFocused()
    await page.keyboard.press('Enter')
    release()
    await expect(panel.getByText('Reading cancelled.')).toBeVisible()
    await expect(panel.locator('time')).toHaveCount(1)
    respond(403)
    await button('Compare now').press('Enter')
    await expect(panel.getByRole('alert')).toContainText('Readings cleared')
    await expect(panel.locator('time')).toHaveCount(0)
    respond(200)
    await button('Save first reading').press('Enter')
    await expect(button('Compare now')).toBeVisible()
    expect(requests()).toEqual(Array(5).fill('GET'))
    await page.getByRole('tab', { name: 'Appearance' }).press('Enter')
    await expect(panel).toHaveCount(0)
    await storage.press('Enter')
    await expect(button('Save first reading')).toBeVisible()
  })

  test('Compare space leaves no reading across logout and login in ' + theme, async ({ page }) => {
    let signedIn = true
    const { button, panel, storage } = await open(page, theme)
    await page.route('**/api/v1/logout', (r) => {
      signedIn = false
      return r.fulfill({ status: 204 })
    })
    await page.route('**/api/v1/login', (r) => {
      signedIn = true
      return r.fulfill({ status: 204 })
    })
    await page.route('**/api/v1/session', (r) =>
      r.fulfill(
        signedIn
          ? { json: { id: 'development', username: 'development', role: 'admin' } }
          : { status: 401, json: {} },
      ),
    )
    await button('Save first reading').press('Enter')
    await expect(button('Compare now')).toBeVisible()
    await page.getByRole('tab', { name: 'Account & trust' }).press('Enter')
    await expect(panel).toHaveCount(0)
    await page.getByRole('button', { name: 'Sign out', exact: true }).press('Enter')
    await page.getByLabel('Password', { exact: true }).fill('synthetic')
    await page.getByRole('button', { name: 'Sign in', exact: true }).press('Enter')
    await storage.press('Enter')
    await expect(button('Save first reading')).toBeVisible()
    await expect(panel.locator('time')).toHaveCount(0)
  })
}
