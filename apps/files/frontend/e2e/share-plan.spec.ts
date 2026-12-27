import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { ApplicationElement } from '@usecloud/app-sdk'

import { mockApi } from './files-fixtures'

test('plan SMB for a checked Shared folder without changing anything', async ({
  page,
  colorScheme,
}, info) => {
  const requests = await mockApi(page)
  await page.clock.install()
  let mode = 'ok'
  const calls: string[] = []
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/apps/files/entries?*', async (route) => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('limit') !== '1') return route.fallback()
    calls.push(route.request().method() + ' ' + url.searchParams.get('path'))
    if (mode === 'hold') await hold
    if (mode === 'denied')
      return route.fulfill({ status: 403, json: { error: { message: 'internal detail' } } })
    if (mode === 'missing') return route.fulfill({ status: 404, json: {} })
    return route.fulfill({
      json: {
        offset: 0,
        limit: 1,
        total: 1,
        entries: [
          { name: 'Project.txt', path: (mode === 'stale' ? 'Other' : 'Projects') + '/Project.txt' },
        ],
      },
    })
  })
  await page.goto('/e2e/fixture.html?theme=' + colorScheme)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const view = button('View')
  const menu = page.getByRole('menuitem', { name: 'Plan network share…' })
  const dialog = page.getByRole('dialog', { name: 'Network share' })
  const shot = async (label: string) => {
    if (process.env.SHARE_CAPTURE)
      await page.screenshot({
        path: process.env.SHARE_CAPTURE + '/' + info.project.name + '-' + label + '.png',
        animations: 'disabled',
      })
  }
  await expect(button('Projects')).toBeVisible()
  await view.press('Enter')
  await expect(page.getByRole('menuitemcheckbox')).toBeVisible()
  await expect(menu).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menuitemcheckbox')).toHaveCount(0)
  await expect(view).toBeFocused()
  await button('Projects').press('Enter')
  await expect(button('Project.txt')).toBeVisible()
  await view.press('Enter')
  await expect(menu).toBeVisible()
  await page.keyboard.press('p')
  await expect(menu).toBeFocused()
  await shot('menu')
  await page.keyboard.press('Enter')
  const field = dialog.getByRole('textbox', { name: 'Share name' })
  await expect(field).toBeFocused()
  await expect(dialog.getByText('Read confirmed')).toBeVisible()
  await expect(dialog.getByText('Not enabled')).toBeVisible()
  await expect(dialog.getByText('Projects', { exact: true })).toBeVisible()
  await field.fill('homes')
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(dialog.locator('code')).toHaveCount(0)
  await field.fill('Household')
  await expect(dialog.locator('code')).toHaveText([
    'smb://<server>/Household',
    '\\\\<server>\\Household',
  ])
  await shot('plan')
  const scan = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(scan.violations).toEqual([])
  await page.keyboard.press('Tab')
  await expect(dialog.locator('summary')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.locator('pre')).toContainText('available = no')
  await expect(dialog.locator('pre')).not.toContainText('Projects')
  await shot('settings')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await expect(dialog).toBeInViewport({ ratio: 1 })
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.keyboard.press('Tab')
  await expect(button('Close')).toBeFocused()
  await page.keyboard.press('Tab')
  const check = button('Recheck folder')
  await expect(check).toBeFocused()
  await expect(check).toBeInViewport({ ratio: 1 })
  await shot('text-200')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = ''
  })
  // 200% reflow equivalent, independent of browser chrome and the root text check.
  const size = page.viewportSize()!
  await page.setViewportSize({ width: size.width / 2, height: size.height / 2 })
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(check).toBeFocused()
  await expect(check).toBeInViewport({ ratio: 1 })
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await shot('half-viewport')
  await page.setViewportSize(size)
  for (const [m, status] of [
    ['stale', 'Not confirmed'],
    ['missing', 'Folder missing'],
    ['denied', 'Access denied'],
  ] as const) {
    mode = m
    await page.keyboard.press('Enter')
    await expect(dialog.getByText(status)).toBeVisible()
    await expect(dialog.locator('code,pre,a')).toHaveCount(0)
    await expect(dialog.getByText('internal detail')).toHaveCount(0)
  }
  await shot('denied')
  mode = 'ok'
  await check.press('Enter')
  await expect(dialog.getByText('Read confirmed')).toBeVisible()
  await page.route('**/api/apps/files/root', (route) => route.fulfill({ status: 403, json: {} }), {
    times: 1,
  })
  await check.press('Enter')
  await expect(dialog.getByText('Access denied')).toBeVisible()
  mode = 'ok'
  await check.press('Enter')
  await expect(dialog.getByText('Read confirmed')).toBeVisible()
  const focusSummary = async () => {
    await expect(check).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(dialog.locator('summary')).toBeFocused()
  }
  await focusSummary()
  await page.clock.fastForward(61000)
  await expect(dialog.getByText('Check expired')).toBeVisible()
  await expect(dialog.locator('code,pre')).toHaveCount(0)
  await expect(check).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByText('Read confirmed')).toBeVisible()
  await focusSummary()
  await page.keyboard.press('Enter')
  await expect(dialog.locator('pre')).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await expect(dialog.getByText('Offline')).toBeVisible()
  await expect(check).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByText('Read confirmed')).toBeVisible()
  await focusSummary()
  await page.keyboard.press('Shift+Tab')
  await expect(field).toBeFocused()
  await page.clock.fastForward(61000)
  await expect(dialog.getByText('Check expired')).toBeVisible()
  await expect(field).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(view).toBeFocused()
  mode = 'hold'
  await page.keyboard.press('Enter')
  await menu.press('Enter')
  await expect(dialog.getByText('Checking…')).toBeVisible()
  await expect.poll(() => calls.length).toBe(9)
  await page.locator('usecloud-files-v0-7-0').evaluate((el) => {
    const app = el as ApplicationElement
    app.host = { ...app.host, permissions: ['storage.shared.read'] }
  })
  await expect(dialog).toHaveCount(0)
  release()
  await view.press('Enter')
  await expect(page.getByRole('menuitemcheckbox')).toBeVisible()
  await expect(menu).toHaveCount(0)
  expect(calls).toEqual(Array(9).fill('GET Projects'))
  expect(requests.every((r) => r.method === 'GET' && /\/(root|entries)$/.test(r.pathname))).toBe(
    true,
  )
})
