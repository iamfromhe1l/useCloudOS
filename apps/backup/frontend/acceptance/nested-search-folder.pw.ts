import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, type Page, test } from '@playwright/test'

import { setup } from './diff-fixture'
import { emptyTar } from './empty-tar'

const scope = {
  plan: 'B'.repeat(26),
  snapshot: 'autumn',
  source: 'Documents',
  revision: 'b'.repeat(64),
}
const query = 'plan'
const empty = 'B/Plans'
const first = 'A/Plans'
const dir = (path: string) => ({ path, kind: 'directory', size: 0 })
const file = (path: string) => ({ path, kind: 'file', size: 25 })
const matches = [
  dir(first),
  dir('A/Plans-old'),
  file('A/Plans-old/other.txt'),
  dir(first + '/Фото'),
  file(first + '/Фото/План.txt'),
  dir(empty),
]
async function search(page: Page, theme: 'light' | 'dark') {
  const { button, date } = await setup(page, theme, scope.plan)
  const calls: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (r.method() !== 'GET' || u.pathname.endsWith('/restore'))
      calls.push(
        r.method() +
          ' ' +
          (u.searchParams.get('subtree') ?? u.searchParams.get('search') ?? u.pathname),
      )
  })
  await page.route('**/api/apps/backup/restore?*search=1*', (r) => {
    const p = new URL(r.request().url()).searchParams
    expect(p.size).toBe(8)
    expect(Object.fromEntries(p)).toEqual({ ...scope, q: query, search: '1', file: '.', pick: '.' })
    return r.fulfill({ json: { ...scope, query, complete: true, matches } })
  })
  await button('Search snapshot').press('Enter')
  const input = page.getByLabel('Name or path')
  await input.fill(query)
  await button('Search').press('Enter')
  const open = (path: string) => button('Open folder ' + path)
  await expect(open(first)).toBeVisible()
  return {
    button,
    date,
    open,
    calls,
    input,
    folder: page.getByRole('region', { name: 'Folder contents' }),
  }
}
for (const theme of ['dark', 'light'] as const)
  for (const mode of ['normal', 'extra', 'edge'])
    test('search folders ' + theme + ' ' + mode, async ({ baseURL }, info) => {
      const compact = info.project.name === 'compact'
      const type =
        mode === 'normal'
          ? info.project.name
          : mode === 'extra'
            ? compact
              ? 'small'
              : 'medium'
            : compact
              ? 'zoom'
              : 'root'
      const ctx = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        executablePath: process.env.USECLOUD_CHROMIUM,
        baseURL,
        locale: 'en-US',
        timezoneId: 'UTC',
        reducedMotion: 'reduce',
        viewport:
          mode === 'normal'
            ? info.project.use.viewport!
            : type === 'medium'
              ? { width: 768, height: 1024 }
              : { width: 320, height: 844 },
      })
      try {
        const page = ctx.pages()[0]!
        if (type === 'zoom') {
          await page.goto('chrome://settings/appearance')
          await page
            .locator('select')
            .filter({ has: page.locator('option', { hasText: '200%' }) })
            .first()
            .selectOption({ label: '200%' })
        }
        const { button, open, calls, folder } = await search(page, theme)
        if (type === 'root')
          await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
        if (type === 'zoom')
          expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
        const shot = async (stage: string) => {
          expect(await folder.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
          await page.screenshot({
            path: info.outputPath(type + '-' + theme + '-' + stage + '.png'),
            animations: 'disabled',
          })
        }
        await open(first).press('Enter')
        await expect(folder.getByRole('heading', { name: first })).toBeFocused()
        await expect(folder).toContainText('autumn')
        await expect(folder).toContainText('Фото/План.txt')
        await expect(folder).not.toContainText('other.txt')
        await expect(folder.getByRole('listitem')).toHaveCount(2)
        await folder.evaluate((e) => e.scrollIntoView({ block: 'start' }))
        await shot('folder')
        expect(
          (
            await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
              .analyze()
          ).violations,
        ).toEqual([])
        await page.keyboard.press('Tab')
        await expect(button('Back to results')).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(open(first)).toBeFocused()
        await open(empty).press('Enter')
        await expect(folder.getByText('This folder is empty.')).toBeVisible()
        await page.keyboard.press('Tab')
        await page.keyboard.press('Tab')
        const download = button('Download folder TAR')
        await expect(download).toBeFocused()
        await page.emulateMedia({ forcedColors: 'active' })
        await download.evaluate((e) => e.scrollIntoView({ block: 'center' }))
        await shot('forced')
        expect(calls).toEqual(['GET 1'])
      } finally {
        await ctx.close()
      }
    })
test('only selected folder TAR, cancel, invalid, cap, denial', async ({ page }) => {
  const { button, open, calls, folder, input } = await search(page, 'dark')
  const tar = emptyTar(empty)
  let release!: () => void
  const hold = new Promise<void>((r) => {
    release = r
  })
  let count = 0,
    saves = 0
  page.on('download', () => saves++)
  await page.route('**/api/apps/backup/restore?*subtree=*', async (r) => {
    const p = new URL(r.request().url()).searchParams
    expect(p.size).toBe(7)
    expect(Object.fromEntries(p)).toEqual({ ...scope, subtree: empty, file: '.', pick: '.' })
    const n = ++count
    if (n === 1) await hold
    if (n === 2) return r.fulfill({ ...tar, body: Buffer.alloc(1536) })
    if (n === 3) return r.fulfill({ status: 413 })
    if (n === 5) return r.fulfill({ status: 403 })
    return r.fulfill(tar)
  })
  await open(empty).press('Enter')
  const download = button('Download folder TAR')
  await download.press('Enter')
  await expect.poll(() => count).toBe(1)
  await folder.getByRole('button', { name: 'Cancel', exact: true }).press('Enter')
  release()
  await expect(download).toBeFocused()
  await download.press('Enter')
  await expect(folder.getByText(/could not be verified/)).toBeVisible()
  await download.press('Enter')
  await expect(folder.getByText(/exceeds download limits/)).toBeVisible()
  expect(saves).toBe(0)
  const event = page.waitForEvent('download')
  await download.press('Enter')
  const saved = await event
  expect(saved.suggestedFilename()).toBe('snapshot-folder.tar')
  expect(await readFile(await saved.path())).toEqual(tar.body)
  await download.press('Enter')
  await expect(page.getByText('Access denied.', { exact: true })).toBeVisible()
  await expect(input).toBeFocused()
  await expect(folder).toHaveCount(0)
  expect(saves).toBe(1)
  expect(calls).toEqual(['GET 1', ...Array(5).fill('GET ' + empty)])
})

test('date change discards a late archive and the old directory', async ({ page }) => {
  const { date, button, open, folder, calls } = await search(page, 'light')
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  let saves = 0
  page.on('download', () => saves++)
  await page.route('**/api/apps/backup/restore?*subtree=*', async (r) => {
    await hold
    await r.fulfill(emptyTar(empty))
  })
  await open(empty).press('Enter')
  await button('Download folder TAR').press('Enter')
  await expect.poll(() => calls).toEqual(['GET 1', 'GET ' + empty])
  const aborted = page.waitForEvent('requestfailed', (r) => r.url().includes('subtree='))
  await date.selectOption('spring')
  await aborted
  release()
  await expect(folder).toHaveCount(0)
  await expect(button('Notes')).toBeVisible()
  await button('Search snapshot').press('Enter')
  await expect(page.getByLabel('Name or path')).toHaveValue('')
  await expect(open(empty)).toHaveCount(0)
  expect(saves).toBe(0)
})
