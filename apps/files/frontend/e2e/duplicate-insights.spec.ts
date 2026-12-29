import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { mockApi, openFiles } from './files-fixtures'
async function open(page: Page, theme?: string) {
  await openFiles(page, theme)
  await page.getByRole('button', { name: 'Actions for Projects', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  const panel = page.locator('[data-entry-details]')
  await expect(panel.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.evaluate(() => document.fonts.ready)
  return panel
}
const endpoint = '**/api/apps/files/duplicate-insights*'
const scope = { path: 'Projects', hidden: false }
const long = 'Projects/Family photos/' + 'Summer trip '.repeat(5) + '湖.jpg'
const sample = {
  ...scope,
  complete: true,
  totals: {
    files: 6,
    duplicateBytes: 5120,
    groups: [
      { size: 4096, paths: ['Projects/Trip.jpg', long] },
      {
        size: 512,
        paths: ['Projects/Work/Invoice.pdf', 'Projects/Invoice.pdf', 'Projects/Scans/Original.pdf'],
      },
    ],
  },
}
async function capture(page: Page, name: string) {
  await page.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
  const panel = page.locator('[data-entry-details]')
  expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  const scan = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(scan.violations).toEqual([])
}
test('explicit read-only check, inspect full paths, then clear incomplete results', async ({
  page,
  colorScheme,
}) => {
  const api = await mockApi(page)
  let n = 0
  let body: object = sample
  await page.route(endpoint, async (route) => {
    const r = route.request()
    expect(r.method()).toBe('GET')
    expect(r.postData()).toBeNull()
    expect(new URL(r.url()).search).toBe('?path=Projects&hidden=0')
    n++
    await route.fulfill({ json: body })
  })
  const panel = await open(page, colorScheme ?? undefined)
  const region = panel.getByRole('region', { name: 'Identical files' })
  const check = region.getByRole('button', { name: 'Find identical files' })
  await expect(panel.getByRole('button', { name: 'Calculate size' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Download folder' })).toBeVisible()
  await capture(page, 'idle')
  expect(n).toBe(0)
  await check.press('Enter')
  await expect(region.getByText('2 groups · 5 KiB repeated')).toBeVisible()
  await expect(check).toBeFocused()
  await page.keyboard.press('Tab')
  const first = region.getByText('2 files · 4 KiB each')
  await expect(first).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(region.getByText(long)).toBeVisible()
  await region.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await capture(page, 'matches')
  expect(n).toBe(1)
  body = { ...scope, complete: false, reason: 'changed' }
  await check.press('Enter')
  await expect(region.getByText(/Files changed/)).toBeVisible()
  await expect(region.getByText(/repeated|Trip.jpg/)).toHaveCount(0)
  await capture(page, 'changed')
  body = { ...scope, complete: true, totals: { files: 2, duplicateBytes: 0, groups: [] } }
  await check.press('Enter')
  await expect(region.getByText('No matches in this check.')).toBeVisible()
  expect(n).toBe(3)
  expect(api.every((r) => r.method === 'GET' && !r.pathname.endsWith('/folder-usage'))).toBe(true)
})
test('cancel, ignore late replies and fail closed on denial or invalid data', async ({
  page,
  colorScheme,
}) => {
  await mockApi(page)
  let release!: () => void
  const held = new Promise<void>((done) => {
    release = done
  })
  let n = 0
  await page.route(endpoint, async (route) => {
    const i = ++n
    if (i === 1) await held
    await route.fulfill({
      status: [200, 200, 200, 403, 429, 504, 200][i] ?? 200,
      json: i === 6 ? { ...sample, path: 'Other' } : sample,
    })
  })
  const panel = await open(page, colorScheme ?? undefined)
  const region = panel.getByRole('region', { name: 'Identical files' })
  const check = region.getByRole('button')
  await check.press('Enter')
  await expect.poll(() => n).toBe(1)
  await expect(check).toHaveText('Cancel check')
  await check.press('Enter')
  await expect(region.getByText('Check stopped.')).toBeVisible()
  release()
  for (const label of [
    /2 groups/,
    /Access denied/,
    /Another check/,
    /timed out/,
    /check this folder/,
  ]) {
    await check.press('Enter')
    await expect(region.getByRole('status')).toHaveText(label)
  }
  expect(n).toBe(6)
  await expect(region.getByText(/repeated|Trip.jpg/)).toHaveCount(0)
})
test('closing during a check, hidden scope change and read revocation invalidate results', async ({
  page,
  colorScheme,
}) => {
  await mockApi(page)
  let release!: () => void
  const held = new Promise<void>((done) => {
    release = done
  })
  let n = 0
  await page.route(endpoint, async (r) => {
    const hidden = ++n > 1
    expect(new URL(r.request().url()).searchParams.get('hidden')).toBe(hidden ? '1' : '0')
    if (!hidden) await held
    await r.fulfill({ json: { ...sample, hidden } })
  })
  const panel = await open(page, colorScheme ?? undefined)
  const check = panel.getByRole('button', { name: 'Find identical files' })
  await check.press('Enter')
  await expect.poll(() => n).toBe(1)
  await panel.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'View', exact: true }).press('Enter')
  await page.getByRole('menuitemcheckbox', { name: 'Show hidden files' }).press('Enter')
  await page.getByRole('button', { name: 'Actions for Projects', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  release()
  await expect(panel.getByText(/Includes hidden files/)).toBeVisible()
  await expect(panel.getByText(/repeated/)).toHaveCount(0)
  await check.press('Enter')
  await expect(panel.getByText(/2 groups/)).toBeVisible()
  await page.locator('usecloud-files-v0-7-0').evaluate((host) => {
    const app = host as import('@usecloud/app-sdk').ApplicationElement
    app.host = { ...app.host, permissions: [] }
  })
  await expect(panel).toHaveCount(0)
  await expect(page.getByText(/Shared storage permission is required/)).toBeVisible()
  expect(n).toBe(2)
})

test('a held read survives panel reflow but not selection change', async ({
  page,
  colorScheme,
  viewport,
}) => {
  await mockApi(page)
  let release!: () => void
  const held = new Promise<void>((done) => {
    release = done
  })
  let n = 0
  await page.route(endpoint, async (r) => {
    n++
    await held
    await r.fulfill({ json: sample })
  })
  const panel = await open(page, colorScheme ?? undefined)
  await panel.getByRole('button', { name: 'Find identical files' }).press('Enter')
  await expect.poll(() => n).toBe(1)
  const compact = viewport!.width < 1024
  await page.setViewportSize(compact ? { width: 1440, height: 900 } : { width: 390, height: 844 })
  if (compact) await expect(page.locator('aside[data-entry-details]')).toBeVisible()
  else await expect(panel).toHaveAttribute('role', 'dialog')
  await expect(panel.getByRole('button', { name: 'Cancel check' })).toBeVisible()
  if (!compact) {
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Actions for Notes.md', exact: true }).press('Enter')
    await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  } else await page.getByRole('button', { name: 'Notes.md', exact: true }).press('Enter')
  await expect(panel.getByText('4 KiB', { exact: true })).toBeVisible()
  release()
  await expect(panel.getByRole('region', { name: 'Identical files' })).toHaveCount(0)
  expect(n).toBe(1)
})
