import { readFileSync } from 'node:fs'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test, type TestInfo } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

const app = (id: string, status = 'running') => {
  const manifest = parse(
    readFileSync(
      new URL('../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
      'utf8',
    ),
  )
  return { manifest, status, grants: manifest.permissions, trust: 'verified', digest: 'fixture' }
}
const systemApplications = ['home', 'settings', 'store'].map((id) => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  route: id === 'home' ? '/' : '/' + id,
  icon: id === 'store' ? 'apps' : id,
  desktop: id !== 'home',
  dock: true,
  colorRole: 'primary',
}))
async function fixture(page: Page, theme: string) {
  await preparePage(page, theme)
  const state = {
    apps: [] as ReturnType<typeof app>[],
    failed: false,
    hold: undefined as Promise<void> | undefined,
  }
  await page.route('**/api/v1/apps', async (route) => {
    await state.hold
    return state.failed
      ? route.fulfill({ status: 503, body: 'unavailable' })
      : route.fulfill({ json: { systemApplications, applications: state.apps } })
  })
  return state
}
async function shot(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(0, 0)
  await assertShellGeometry(page)
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    ),
  ).toEqual([])
  await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
}
for (const theme of ['dark', 'light']) {
  test('NAS Home ' + theme, async ({ page }, info) => {
    const state = await fixture(page, theme)
    await page.goto('/')
    await expect(page.getByText('Files is not installed.')).toBeVisible()
    await expect(page.getByRole('meter')).toBeVisible()
    await shot(page, info, 'clean')
    state.apps = [app('files'), app('backup', 'stopped')]
    await page.reload()
    await expect(page.getByText('Household archive', { exact: true })).toBeVisible()
    await shot(page, info, 'partial')
  })
}

test('Setup navigation uses only supported routes, with no automatic writes', async ({ page }) => {
  const state = await fixture(page, 'dark')
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET' || r.url().includes('/api/apps/')) requests.push(r.url())
  })
  await page.goto('/')
  const setup = page.getByRole('region', { name: 'Home setup' })
  const storage = setup.getByRole('link', { name: /Review storage/ })
  await expect(storage).toBeVisible()
  for (let i = 0; i < 30 && !(await storage.evaluate((el) => document.activeElement === el)); i++)
    await page.keyboard.press('Tab')
  await expect(storage).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'Storage', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await page.goBack()
  await setup.getByRole('link', { name: 'Set up Backup in Store' }).press('Enter')
  await expect(page).toHaveURL(/\/store$/)
  await page.goBack()
  await setup.getByRole('link', { name: /Add apps/ }).press('Enter')
  await expect(page).toHaveURL(/\/store$/)
  state.apps = [app('files'), app('backup', 'stopped')]
  await page.goto('/')
  await setup.getByRole('link', { name: /Backup Installed · stopped/ }).press('Enter')
  await expect(page.getByRole('tab', { name: 'Apps', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  expect(requests).toEqual([])
})

test('Setup checks withhold stale links and restore focus on retry', async ({ page }, info) => {
  await page.clock.install()
  const state = await fixture(page, 'dark')
  await page.goto('/')
  const setup = page.getByRole('region', { name: 'Home setup' })
  const files = setup.getByRole('link', { name: 'Find Files in Store' })
  await files.focus()
  let release!: () => void
  state.hold = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.clock.fastForward(31000)
  await expect(setup.getByText('Checking Files status…')).toBeVisible()
  await expect(files).toHaveCount(0)
  await expect(setup.getByText('Status unconfirmed')).toHaveCount(2)
  await expect(page.getByRole('heading', { name: 'Your cloud at home' })).toBeFocused()
  state.failed = true
  release()
  await expect(setup.getByText('Files status could not be confirmed.')).toBeVisible({
    timeout: 15000,
  })
  await shot(page, info, 'stale')
  state.failed = false
  state.apps = [app('files')]
  await setup.getByRole('button', { name: 'Retry Files status' }).press('Enter')
  await expect(page.getByRole('link', { name: 'Browse files' })).toBeFocused()
  await expect(setup.getByRole('link', { name: 'Set up Backup in Store' })).toBeVisible()
})

test('Running apps retire setup without claiming a copy exists', async ({ page }) => {
  const state = await fixture(page, 'light')
  state.apps = [app('files'), app('backup')]
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Open Backup' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Home setup' })).toHaveCount(0)
  await expect(page.getByText(/backup complete|backup exists|protected by backup/i)).toHaveCount(0)
  await expect(page.getByText('Household archive', { exact: true })).toBeVisible()
})

test('Ordinary household member has no setup or management actions', async ({ page }) => {
  await fixture(page, 'light')
  await page.route('**/api/v1/session', (r) =>
    r.fulfill({ json: { id: 'member', role: 'user', username: 'member' } }),
  )
  await page.goto('/')
  await expect(page.getByText('Files is not installed.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Home setup' })).toHaveCount(0)
  await expect(page.locator('a[href="/settings?section=apps"]')).toHaveCount(0)
})

test('Backup shortcut removal restores focus only if it was still focused', async ({ page }) => {
  await page.clock.install()
  const state = await fixture(page, 'dark')
  state.apps = [app('files'), app('backup')]
  await page.goto('/')
  const backup = page.getByRole('link', { name: 'Open Backup' })
  const outside = page
    .getByRole('navigation', { name: 'Desktop applications' })
    .getByRole('link', { name: 'Settings' })
  const heading = page.getByRole('heading', { name: 'Your cloud at home' })
  for (const moveAway of [false, true]) {
    await backup.focus()
    await expect(backup).toBeFocused()
    if (moveAway) await outside.focus()
    let release!: () => void
    state.hold = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.clock.fastForward(31000)
    await expect(backup).toHaveCount(0)
    const target = moveAway ? outside : heading
    await expect(target).toBeFocused()
    release()
    await expect(backup).toBeVisible()
    await expect(target).toBeFocused()
  }
})

for (const theme of ['dark', 'light']) {
  test('Read-only data mount keeps browsing available in ' + theme, async ({ page }, info) => {
    const state = await fixture(page, theme)
    state.apps = [app('files'), app('backup')]
    await page.route('**/api/v1/storage/filesystems', (route) =>
      route.fulfill({
        json: {
          filesystems: [
            {
              mount_point: '/data',
              total_bytes: 100e9,
              available_bytes: 30e9,
              used_bytes: 70e9,
              mount_mode: 'read-only',
            },
          ],
        },
      }),
    )
    await page.goto('/')
    await expect(page.getByRole('meter')).toBeVisible()
    const summary = page.getByText('Household archive', { exact: true })
    await summary.press('Enter')
    await page.keyboard.press('Tab')
    const archive = page.locator('[data-household-archive]')
    const link = archive.getByRole('link')
    await expect(link).toBeFocused()
    await archive.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await shot(page, info, 'archive-' + theme)
    await expect(archive.getByText(/Upload files|create one/)).toHaveCount(0)
    await expect(link).toHaveAccessibleName('Open Files to browse')
    await expect(link).toHaveAttribute('href', '/apps/files')
    await expect(page.getByText('/data is read-only')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Review storage' })).toHaveAttribute(
      'href',
      '/settings?section=storage',
    )
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
    await link.scrollIntoViewIfNeeded()
    await expect(link).toBeFocused()
    await shot(page, info, 'root200-' + theme)
  })
}

test('A stale read-only report keeps the focused browse link without claiming a current restriction', async ({
  page,
}) => {
  const state = await fixture(page, 'dark')
  state.apps = [app('files'), app('backup')]
  let failed = false
  await page.route('**/api/v1/storage/filesystems', (route) =>
    failed
      ? route.fulfill({ status: 503 })
      : route.fulfill({
          json: { filesystems: [{ mount_point: '/data', mount_mode: 'read-only' }] },
        }),
  )
  await page.goto('/')
  await expect(page.getByText('/data is read-only')).toBeVisible()
  await page.getByText('Household archive', { exact: true }).press('Enter')
  await page.keyboard.press('Tab')
  const browse = page.getByRole('link', { name: 'Open Files to browse' })
  await expect(browse).toBeFocused()
  failed = true
  await page.clock.setFixedTime(new Date((await page.evaluate(() => Date.now())) + 6000))
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByText('Storage unavailable', { exact: true })).toBeVisible()
  await expect(page.getByText('/data is read-only')).toHaveCount(0)
  await expect(page.getByText(/mount mode is unconfirmed/)).toBeVisible()
  await expect(browse).toBeFocused()
})
