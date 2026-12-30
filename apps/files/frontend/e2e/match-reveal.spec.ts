import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, test } from '@playwright/test'

import { details, endpoint, sample, selectPair } from './compare-fixture'
import { MODIFIED } from './files-fixtures'

const name = 'Trip to 京都.txt'
const item = (folder: string) => ({
  name,
  path: folder + '/' + name,
  kind: 'file',
  size: 42,
  modifiedAt: MODIFIED,
})
const listing = (folder: string) => ({ entries: [item(folder)], offset: 0, total: 1, limit: 100 })
const scan = '**/api/apps/files/duplicate-insights*'

test('show each existing side and return to the same filtered result', async ({
  page,
  colorScheme,
}) => {
  const { panel, calls } = await details(page, colorScheme!)
  await page.route(endpoint, (r) => r.fulfill({ json: sample }))
  const { area, button, mode, check } = await selectPair(page)
  await mode.check()
  const requests: string[] = []
  await page.route('**/api/apps/files/entries?*', (r) => {
    const req = r.request()
    requests.push(req.method() + ' ' + new URL(req.url()).search)
    return r.fulfill({ json: listing(new URL(req.url()).searchParams.get('path')!) })
  })
  await check.press('Enter')
  await expect(area.getByRole('button', { name: /Show in folder/ })).toHaveCount(4)
  await expect(
    area.getByRole('button', { name: 'Show in folder · Left · Projects/Empty', exact: true }),
  ).toBeVisible()
  await expect(
    area.getByRole('button', { name: 'Show in folder · Right · Archive/Plans.md', exact: true }),
  ).toBeVisible()
  await button('Content differs · 1').press('Enter')
  await expect(area.getByText('Notes/' + name)).toBeVisible()
  expect(requests).toEqual([])
  const shot = async (stage: string) => {
    await page.screenshot({
      path: test.info().outputPath(colorScheme + '-' + stage + '.png'),
      animations: 'disabled',
    })
    expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  }
  await area.getByText('Notes/' + name).scrollIntoViewIfNeeded()
  await shot('results')
  for (const [side, root] of [
    ['Left', 'Projects'],
    ['Right', 'Archive'],
  ] as const) {
    const action = area.getByRole('button', { name: 'Show in folder · ' + side })
    await action.press('Enter')
    const view = area.getByRole('region', { name: 'Containing folder' })
    await expect(view.getByRole('heading')).toHaveText('Shared / ' + root + '/Notes')
    await expect(view.getByText(name, { exact: true })).toBeVisible()
    const back = button('Back to results')
    await expect(back).toBeFocused()
    await shot(side)
    expect(
      (
        await new AxeBuilder({ page })
          .include('usecloud-files-v0-7-0')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([])
    await back.press('Enter')
    await expect(action).toBeFocused()
  }
  expect(requests).toEqual(
    ['Projects', 'Archive'].map(
      (root) => 'GET ?path=' + root + '%2FNotes&sort=name&hidden=0&offset=0&limit=100',
    ),
  )
  expect(calls.every((c) => c.method === 'GET')).toBe(true)
})

async function duplicates(page: import('@playwright/test').Page, theme: string) {
  const { panel, calls } = await details(page, theme)
  const folder = 'Projects/Notes'
  const paths = [folder + '/' + name, 'Projects/Other/' + name]
  const queries: string[] = []
  await page.route(scan, (r) => {
    queries.push(r.request().method() + ' ' + new URL(r.request().url()).search)
    return r.fulfill({
      json: {
        path: 'Projects',
        hidden: false,
        complete: true,
        totals: { files: 2, duplicateBytes: 42, groups: [{ size: 42, paths }] },
      },
    })
  })
  const area = panel.getByRole('region', { name: 'Identical files' })
  const check = area.getByRole('button', { name: 'Find identical files' })
  await check.press('Enter')
  await area.getByText('2 files · 42 B each').press('Enter')
  const action = area.getByRole('button', { name: 'Show in folder · ' + paths[0], exact: true })
  await expect(action).toBeVisible()
  return { panel, calls, queries, folder, area, check, action }
}
test('duplicate lookup is explicit, cancellable and never falls back or opens contents', async ({
  page,
  colorScheme,
}) => {
  const { calls, queries, folder, area, check, action } = await duplicates(page, colorScheme!)
  const reads: string[] = []
  const held = Promise.withResolvers<void>()
  const ready = Promise.withResolvers<void>()
  await page.route('**/api/apps/files/entries?*', async (r) => {
    const req = r.request()
    const p = new URL(req.url()).searchParams
    reads.push(req.method() + ' ' + p.get('path'))
    const data = listing(folder)
    switch (reads.length) {
      case 1:
        ready.resolve()
        await held.promise
        return r.fulfill({ json: data })
      case 2:
        return r.fulfill({ status: 404 })
      case 3:
        return r.fulfill({ json: { ...data, total: 101 } })
      case 4:
        expect(p.get('q')).toBe(name)
        return r.fulfill({ json: data })
      case 5:
        return r.fulfill({ json: { ...data, entries: [{ ...item(folder), size: 41 }] } })
      default:
        return r.fulfill({ status: 403 })
    }
  })
  const back = area.getByRole('button', { name: 'Back to results' })
  expect(reads).toEqual([])
  await action.press('Enter')
  await ready.promise
  await area.getByRole('button', { name: 'Cancel' }).press('Enter')
  await expect(action).toBeFocused()
  await action.press('Enter')
  await expect(area.getByText('No longer listed here.')).toBeVisible()
  held.resolve()
  await back.press('Enter')
  await action.press('Enter')
  await expect(area.getByText(/Too many items/)).toBeVisible()
  await area.getByRole('button', { name: 'Filter by name' }).press('Enter')
  await expect(area.getByText(name, { exact: true })).toBeVisible()
  await back.press('Enter')
  await expect(action).toBeFocused()
  await action.press('Enter')
  await expect(area.getByText('The item has changed.')).toBeVisible()
  await back.press('Enter')
  await action.press('Enter')
  await expect(area.getByText(/Access denied/)).toBeVisible()
  await expect(action).toHaveCount(0)
  await expect(check).toBeFocused()
  expect(reads).toEqual(Array(6).fill('GET ' + folder))
  expect(queries).toEqual(['GET ?path=Projects&hidden=0'])
  expect(
    calls.every(
      (c) =>
        c.method === 'GET' &&
        ['/api/apps/files/entries', '/api/apps/files/root'].includes(c.pathname),
    ),
  ).toBe(true)
})

for (const mode of ['zoom', 'root']) {
  test('duplicate folder 320 ' + mode, async ({ baseURL, colorScheme }) => {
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
      if (mode === 'zoom') {
        await page.goto('chrome://settings/appearance')
        await page
          .locator('select')
          .filter({ has: page.locator('option', { hasText: '200%' }) })
          .first()
          .selectOption({ label: '200%' })
      }
      const { action, folder, panel, area } = await duplicates(page, colorScheme!)
      if (mode === 'root')
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
      expect(await page.evaluate(() => innerWidth)).toBe(mode === 'zoom' ? 160 : 320)
      await page.route('**/api/apps/files/entries?*', (r) => r.fulfill({ json: listing(folder) }))
      const shot = async (stage: string) => {
        expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
        await page.screenshot({
          path: test.info().outputPath(colorScheme + '-' + mode + '-' + stage + '.png'),
          animations: 'disabled',
        })
      }
      await action.focus()
      await shot('action')
      await action.press('Enter')
      await expect(area.getByText(name, { exact: true })).toBeVisible()
      const back = area.getByRole('button', { name: 'Back to results' })
      await expect(back).toBeFocused()
      await area
        .getByRole('region', { name: 'Containing folder' })
        .evaluate((e) => e.scrollIntoView({ block: 'start' }))
      await shot('listing')
      await page.emulateMedia({ forcedColors: 'active' })
      await shot('forced')
      await back.press('Enter')
      await expect(action).toBeFocused()
      await action.press('Enter')
      await expect(back).toBeFocused()
      await page.locator('usecloud-files-v0-7-0').evaluate((host) => {
        const app = host as import('@usecloud/app-sdk').ApplicationElement
        app.host = { ...app.host, permissions: [] }
      })
      await expect(panel).toHaveCount(0)
      await expect(page.getByText(/Shared storage permission is required/)).toBeVisible()
    } finally {
      await ctx.close()
    }
  })
}

test('browse the verified parent through Files without opening the file', async ({
  page,
  colorScheme,
}) => {
  const { area, action, folder, queries } = await duplicates(page, colorScheme!)
  const reads: string[] = []
  await page.route('**/api/apps/files/**', (route) => {
    const url = new URL(route.request().url())
    reads.push(route.request().method() + ' ' + url.pathname + ' ' + url.searchParams.get('path'))
    if (url.pathname.endsWith('/entries')) return route.fulfill({ json: listing(folder) })
    return route.fallback()
  })
  await action.press('Enter')
  await area.getByRole('button', { name: 'Browse folder' }).press('Enter')
  await expect(page.locator('[data-entry-details]')).toHaveCount(0)
  await expect(
    page
      .getByRole('list', { name: 'Files and folders' })
      .getByRole('button', { name, exact: true }),
  ).toBeVisible()
  expect(reads).toEqual(Array(2).fill('GET /api/apps/files/entries ' + folder))
  expect(queries).toHaveLength(1)
})
