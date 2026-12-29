import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { openSnapshot } from './nested-fixture'

const endpoint = '**/api/apps/backup/restore?*subtree=*'
const name = 'Download this folder'
function emptyFolder() {
  const tar = Buffer.alloc(1536)
  tar.write('Scans/')
  for (const [offset, size] of [
    [100, 8],
    [108, 8],
    [116, 8],
    [124, 12],
    [136, 12],
  ] as const)
    tar.write('0'.repeat(size - 1), offset)
  tar.fill(32, 148, 156)
  tar.write('5', 156)
  tar.write('ustar', 257)
  tar.write('00', 263)
  tar.write(
    tar
      .reduce((a, b) => a + b, 0)
      .toString(8)
      .padStart(6, '0') + '\0 ',
    148,
  )
  return tar
}
const archive = {
  body: emptyFolder(),
  headers: {
    'Content-Type': 'application/x-tar',
    'Content-Disposition': 'attachment; filename=snapshot-folder.tar',
    'Content-Length': '1536',
  },
}
for (const theme of ['dark', 'light'] as const)
  test('subtree keyboard and empty folder ' + theme, async ({ page }, info) => {
    const { point, calls } = await openSnapshot(page, theme)
    const button = page.getByRole('button', { name, exact: true })
    const up = page.getByRole('button', { name: 'Up one folder' })
    await up.press('Enter')
    await expect(button).toHaveCount(0)
    await page.route('**/api/apps/backup/restore?*browse=1*', (route) =>
      route.fulfill({ json: { entries: [] } }),
    )
    await page.getByRole('button', { name: 'Scans', exact: true }).press('Enter')
    await expect(page.getByText('This folder is empty.')).toBeVisible()
    await up.focus()
    await page.keyboard.press('Tab')
    await expect(button).toBeFocused()
    await button.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: info.outputPath('empty.png') })
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(results.violations).toEqual([])
    const requests: string[] = []
    await page.route(endpoint, (route) => {
      const req = route.request()
      expect(req.method()).toBe('GET')
      const params = new URL(req.url()).searchParams
      expect(params.size).toBe(7)
      expect(Object.fromEntries(params)).toEqual({
        plan: 'family',
        ...point,
        source: 'Documents',
        subtree: 'Scans',
        file: '.',
        pick: '.',
      })
      requests.push(req.url())
      return route.fulfill(archive)
    })
    expect(calls).toEqual([])
    const download = page.waitForEvent('download')
    await button.press('Enter')
    const file = await download
    expect(file.suggestedFilename()).toBe('snapshot-folder.tar')
    expect(await file.failure()).toBeNull()
    await expect(button).toBeFocused()
    expect(requests).toHaveLength(1)
    expect(calls).toEqual([])
  })
test('cancel, deny and leave without saving or falling back', async ({ page }) => {
  const { calls } = await openSnapshot(page, 'dark')
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  let reads = 0
  let saved = 0
  page.on('download', () => saved++)
  await page.route(endpoint, async (route) => {
    if (++reads === 2) return route.fulfill({ status: 403 })
    await held
    await route.fulfill(archive)
  })
  const button = page.getByRole('button', { name, exact: true })
  await button.press('Enter')
  await expect.poll(() => reads).toBe(1)
  await page.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  await expect(button).toBeFocused()
  await button.press('Enter')
  await expect(page.getByText('Access denied.')).toBeVisible()
  await button.press('Enter')
  await expect.poll(() => reads).toBe(3)
  await page.getByRole('button', { name: 'Up one folder' }).press('Enter')
  release()
  await expect(page.getByRole('button', { name: 'Scans', exact: true })).toBeVisible()
  expect(reads).toBe(3)
  expect(saved).toBe(0)
  expect(calls).toEqual([])
})
test('legacy snapshot has no folder action', async ({ page }) => {
  const { calls } = await openSnapshot(page, 'light', false)
  await expect(page.getByRole('button', { name })).toHaveCount(0)
  expect(calls).toEqual([])
})

test('stale and unexpected whole-archive responses never download', async ({ page }) => {
  const { calls } = await openSnapshot(page, 'light')
  const button = page.getByRole('button', { name, exact: true })
  let reads = 0
  const saves: string[] = []
  page.on('download', (file) => saves.push(file.suggestedFilename()))
  await page.route(endpoint, (route) =>
    ++reads === 1
      ? route.fulfill({ status: 409 })
      : route.fulfill({
          ...archive,
          headers: {
            ...archive.headers,
            'Content-Disposition': 'attachment; filename=snapshot.tar',
          },
        }),
  )
  await button.press('Enter')
  await expect(page.getByText(/Snapshot changed or busy/)).toBeVisible()
  await button.press('Enter')
  await expect(page.getByText(/Folder archive could not be verified/)).toBeVisible()
  await expect(button).toBeFocused()
  expect(reads).toBe(2)
  expect(calls).toEqual([])
  expect(saves).toEqual([])
})
