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
const sample = {
  path: 'Projects',
  hidden: false,
  complete: true,
  totals: {
    bytes: 12345,
    files: 4,
    folders: 2,
    largest: [
      { name: 'Reports', bytes: 10000 },
      { name: 'Photos', bytes: 2020 },
    ],
  },
}
const endpoint = '**/api/apps/files/folder-usage?*'
test('folder size is explicit and child navigation stays in Shared', async ({
  page,
  colorScheme,
}, info) => {
  const requestsLog = await mockApi(page)
  let requests = 0
  await page.route(endpoint, (route) => {
    requests++
    expect(route.request().method()).toBe('GET')
    expect(new URL(route.request().url()).search).toBe('?path=Projects&hidden=0')
    return route.fulfill({ json: sample })
  })
  const panel = await open(page, colorScheme ?? undefined)
  const capture = async (name: string) => {
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
    expect(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
    expect(
      (
        await new AxeBuilder({ page })
          .include('usecloud-files-v0-7-0')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([])
  }
  const action = panel.getByRole('button', { name: 'Calculate size' })
  await expect(action).toBeVisible()
  await capture('idle')
  expect(requests).toBe(0)
  expect(requestsLog.some((r) => r.pathname.endsWith('/folder-usage'))).toBe(false)
  await page.keyboard.press('Tab')
  await expect(action).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(panel.getByText('12.1 KiB')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Recalculate' })).toBeFocused()
  await capture('result')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await expect(page.getByRole('dialog', { name: 'Entry details' })).toBeVisible()
  await panel.getByText('12.1 KiB').evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await capture('root200')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = ''
  })
  if (info.project.name.startsWith('desktop')) {
    await expect(page.getByRole('complementary', { name: 'Entry details' })).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused()
    await page.keyboard.press('Tab')
  }
  await expect(panel.getByRole('button', { name: 'Recalculate' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('button', { name: /Reports/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(panel).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Reports', exact: true })).toBeFocused()
  expect(requests).toBe(1)
})
test('clear old totals and ignore cancelled, incomplete and denied reads', async ({
  page,
  colorScheme,
}, info) => {
  await mockApi(page)
  const panel = await open(page, colorScheme ?? undefined)
  let n = 0
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(endpoint, async (route) => {
    const i = ++n
    if (i === 1) await held
    if (i === 2)
      return route.fulfill({
        json: { path: 'Projects', hidden: false, complete: false, reason: 'limit' },
      })
    if (i === 3) return route.fulfill({ status: 429, json: { error: { code: 'USAGE_BUSY' } } })
    if (i === 5) return route.fulfill({ status: 403 })
    await route.fulfill({ json: sample })
  })
  const act = (name: string) => panel.getByRole('button', { name, exact: true }).press('Enter')
  await act('Calculate size')
  await expect.poll(() => n).toBe(1)
  await act('Cancel')
  release()
  await expect(panel.getByText('Calculation cancelled.')).toBeVisible()
  await act('Retry')
  await expect(panel.getByText(/Too many entries/)).toBeVisible()
  await page.screenshot({ path: info.outputPath('limit.png') })
  await act('Retry')
  await expect(panel.getByText(/Another calculation/)).toBeVisible()
  await act('Retry')
  await expect(panel.getByText('12.1 KiB')).toBeVisible()
  await act('Recalculate')
  await expect(panel.getByText(/Access unavailable/)).toBeVisible()
  await expect(panel.getByText('12.1 KiB')).toHaveCount(0)
  await expect(panel.getByText('Reports')).toHaveCount(0)
  expect(n).toBe(5)
})

test('closing before response and changing hidden mode invalidates usage', async ({
  page,
  colorScheme,
}) => {
  await mockApi(page)
  let count = 0
  let release!: () => void
  const held = new Promise<void>((done) => {
    release = done
  })
  await page.route(endpoint, async (route) => {
    const i = ++count
    expect(new URL(route.request().url()).searchParams.get('hidden')).toBe(i === 1 ? '0' : '1')
    if (i === 1) await held
    await route.fulfill({
      json:
        i === 1
          ? sample
          : { ...sample, hidden: true, totals: { bytes: 0, folders: 0, files: 0, largest: [] } },
    })
  })
  const panel = await open(page, colorScheme ?? undefined)
  const action = panel.getByRole('button', { name: 'Calculate size' })
  await action.press('Enter')
  await expect.poll(() => count).toBe(1)
  await panel.getByRole('button', { name: 'Close', exact: true }).press('Enter')
  await expect(panel).toHaveCount(0)
  await page.getByRole('button', { name: 'View', exact: true }).press('Enter')
  await page.getByRole('menuitemcheckbox', { name: 'Show hidden files' }).press('Enter')
  await page.getByRole('button', { name: 'Actions for Projects', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  await expect(panel.getByText(/Hidden items included/)).toBeVisible()
  await action.press('Enter')
  await expect(panel.getByText('0 B', { exact: true })).toBeVisible()
  release()
  await expect(panel.getByText('Reports')).toHaveCount(0)
  expect(count).toBe(2)
})

test('revoking Shared read removes completed usage and never resumes it', async ({
  page,
  colorScheme,
}) => {
  await mockApi(page)
  let n = 0
  await page.route(endpoint, (r) => {
    n++
    return r.fulfill({ json: sample })
  })
  const panel = await open(page, colorScheme ?? undefined)
  await panel.getByRole('button', { name: 'Calculate size' }).press('Enter')
  await expect(panel.getByText('12.1 KiB')).toBeVisible()
  const access = async (read: boolean) =>
    page.locator('usecloud-files-v0-7-0').evaluate((host, read) => {
      const app = host as import('@usecloud/app-sdk').ApplicationElement
      app.host = { ...app.host, permissions: read ? ['storage.shared.read'] : [] }
    }, read)
  await access(false)
  await expect(page.getByText(/Shared storage permission is required/)).toBeVisible()
  await expect(panel).toHaveCount(0)
  await access(true)
  await page.getByRole('button', { name: 'Actions for Projects', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  await expect(panel.getByRole('button', { name: 'Calculate size' })).toBeVisible()
  await expect(panel.getByText('Reports')).toHaveCount(0)
  expect(n).toBe(1)
})

test('switching to file details discards an outstanding folder calculation', async ({
  page,
  colorScheme,
  viewport,
}) => {
  await mockApi(page)
  let release!: () => void
  const held = new Promise<void>((done) => {
    release = done
  })
  let reads = 0
  await page.route(endpoint, async (route) => {
    reads++
    await held
    await route.fulfill({ json: sample })
  })
  const panel = await open(page, colorScheme ?? undefined)
  await panel.getByRole('button', { name: 'Calculate size' }).press('Enter')
  await expect.poll(() => reads).toBe(1)
  if (viewport!.width < 1024) {
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Actions for Notes.md', exact: true }).press('Enter')
    await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  } else await page.getByRole('button', { name: 'Notes.md', exact: true }).press('Enter')
  await expect(panel.getByText('4 KiB', { exact: true })).toBeVisible()
  release()
  await expect(panel.getByText('Reports')).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Calculate size' })).toHaveCount(0)
  expect(reads).toBe(1)
})
