import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, type Locator, type Page, test } from '@playwright/test'

import { details } from './compare-fixture'
import { MODIFIED } from './files-fixtures'

const name = 'Отчёт.pdf'
const hits = ['A', 'B'].map((dir) => ({
  path: 'Projects/' + dir + '/' + name,
  kind: 'file',
  size: 7,
}))
const route = '**/api/apps/files/tree-search?*'
async function review(page: Page, theme: string, stage: string) {
  const { panel } = await details(page, theme)
  const summary = panel.getByText('Search including subfolders', { exact: true })
  const calls: string[] = []
  await page.route(route, (r) => {
    const req = r.request()
    calls.push(req.method() + ' ' + new URL(req.url()).search)
    return r.fulfill({ json: { root: 'Projects', query: 'отчёт', reason: '', hits } })
  })
  await summary.press('Enter')
  const input = panel.getByLabel('File or folder name')
  await input.fill('отчёт')
  expect(calls).toEqual([])
  await input.press('Enter')
  const target = panel.getByRole('button', { name: 'Show in folder · ' + hits[1]!.path })
  await expect(target).toBeVisible()
  await panel.getByText('A/' + name).scrollIntoViewIfNeeded()
  expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: test.info().outputPath(stage + '.png'), animations: 'disabled' })
  expect(calls).toEqual([
    'GET ?' + new URLSearchParams({ path: 'Projects', q: 'отчёт', hidden: '0', limit: '100' }),
  ])
  return { panel, target, calls }
}
async function focusAfterRemoval(page: Page, panel: Locator, target: Locator) {
  const input = panel.getByLabel('File or folder name')
  const search = panel.getByRole('button', { name: 'Search tree' })
  await target.focus()
  await expect(target).toBeFocused()
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await expect(target).toHaveCount(0)
  await expect(input).toBeFocused()
  await expect(input).toBeInViewport()
  for (const moved of [true, false]) {
    await input.press('Enter')
    const held = Promise.withResolvers<void>()
    await page.route(
      '**/api/apps/files/entries?*',
      async (r) => {
        await held.promise
        await r.fulfill({ status: 403, json: {} })
      },
      { times: 1 },
    )
    try {
      await target.press('Enter')
      await expect(
        panel
          .getByRole('region', { name: 'Containing folder' })
          .getByRole('button', { name: 'Cancel' }),
      ).toBeFocused()
      if (moved) {
        await page.keyboard.press('Shift+Tab')
        await expect(search).toBeFocused()
      }
    } finally {
      held.resolve()
    }
    await expect(panel.getByText('Access denied.', { exact: true })).toBeVisible()
    await expect(moved ? search : input).toBeFocused()
    await expect(moved ? search : input).toBeInViewport()
  }
}

for (const width of [320, 768, 1440]) {
  test('nested names and exact return ' + width, async ({ page, colorScheme }) => {
    await page.setViewportSize({ width, height: 844 })
    const { target, panel, calls } = await review(page, colorScheme!, String(width))
    const scan = await new AxeBuilder({ page })
      .include('usecloud-files-v0-7-0')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(scan.violations).toEqual([])
    await page.route('**/api/apps/files/entries?*', (r) => {
      expect(new URL(r.request().url()).searchParams.get('path')).toBe('Projects/B')
      return r.fulfill({
        json: {
          entries: [{ ...hits[1], name, modifiedAt: MODIFIED }],
          offset: 0,
          total: 1,
          limit: 100,
        },
      })
    })
    await target.press('Enter')
    await expect(panel.getByText('Shared / Projects/B', { exact: true })).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Browse folder' })).toBeVisible()
    await panel.getByRole('button', { name: 'Back to results' }).press('Enter')
    await expect(target).toBeFocused()
    expect(calls).toHaveLength(1)
    await focusAfterRemoval(page, panel, target)
  })
}
test('cancel and discard late search before denial', async ({ page, colorScheme }) => {
  const { panel } = await details(page, colorScheme!)
  const held = Promise.withResolvers<void>()
  let count = 0
  await page.route(route, async (r) => {
    if (++count === 1) {
      await held.promise
      return r.fulfill({ json: { root: 'Projects', query: 'отчёт', reason: '', hits } })
    }
    return r.fulfill({ status: 403, json: {} })
  })
  await panel.getByText('Search including subfolders').press('Enter')
  const input = panel.getByLabel('File or folder name')
  await input.fill('отчёт')
  await input.press('Enter')
  await expect.poll(() => count).toBe(1)
  await panel.getByRole('button', { name: 'Cancel search' }).press('Enter')
  held.resolve()
  await expect(input).toBeFocused()
  await input.press('Enter')
  await expect(panel.getByText('Access denied.')).toBeVisible()
  await expect(panel.getByText('B/' + name)).toHaveCount(0)
  expect(count).toBe(2)
})
test('real 200 percent zoom', async ({ baseURL, colorScheme }) => {
  const ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.USECLOUD_CHROMIUM,
    baseURL,
    viewport: { width: 320, height: 844 },
    colorScheme,
    reducedMotion: 'reduce',
  })
  try {
    const page = ctx.pages()[0]!
    await page.goto('chrome://settings/appearance')
    await page
      .locator('select')
      .filter({ has: page.locator('option', { hasText: '200%' }) })
      .first()
      .selectOption({ label: '200%' })
    const { panel, target } = await review(page, colorScheme!, 'zoom')
    await focusAfterRemoval(page, panel, target)
    expect(await page.evaluate(() => innerWidth)).toBe(160)
  } finally {
    await ctx.close()
  }
})
