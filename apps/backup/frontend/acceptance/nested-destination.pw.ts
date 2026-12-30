import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, test } from '@playwright/test'

import { editDestination } from './nested-fixture'

const entries = '**/api/apps/files/entries?*'
const listing = (path: string, names: string[], offset = 0, total = names.length) => ({
  entries: names.map((name) => ({
    name,
    kind: 'directory',
    path: path ? path + '/' + name : name,
  })),
  limit: 100,
  total,
  offset,
})

for (const theme of ['light', 'dark'] as const)
  test('page two to nested Shared preview ' + theme, async ({ page }, info) => {
    const { calls, editor, button, folder, browse, picker } = await editDestination(page, theme)
    const reads: string[] = []
    await page.route(entries, async (route) => {
      expect(route.request().method()).toBe('GET')
      const q = new URL(route.request().url()).searchParams
      const path = q.get('path')!
      const offset = Number(q.get('offset'))
      expect(Object.fromEntries(q)).toEqual({
        path,
        offset: String(offset),
        limit: '100',
        hidden: '0',
        sort: 'name',
      })
      reads.push(path + ':' + offset)
      const names =
        path === 'Этаж'
          ? ['3']
          : path
            ? []
            : offset
              ? ['Этаж']
              : Array.from({ length: 100 }, (_, i) => 'Folder ' + i)
      await route.fulfill({ json: listing(path, names, offset, path ? names.length : 101) })
    })
    const source = 'Documents/Scans/Receipt.pdf'
    const target = 'Этаж/3/Restored-Receipt.pdf'
    await page.route('**/api/apps/files/restore-copy?*', async (r) => {
      expect(r.request().method()).toBe('POST')
      expect(Object.fromEntries(new URL(r.request().url()).searchParams)).toEqual({
        mode: 'preview',
        source,
        target,
      })
      expect(r.request().postDataBuffer()?.length ?? 0).toBe(0)
      calls.push('preview')
      await r.fulfill({ json: { source, target } })
    })
    expect(calls).toEqual([])
    await browse.press('Enter')
    await button('Next').press('Enter')
    await button('Этаж').press('Enter')
    await button('3').press('Enter')
    await expect(picker.getByText(/0 entries/)).toBeVisible()
    await expect(button('Review copy')).toBeDisabled()
    await picker.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: info.outputPath('empty.png') })
    await button('Use this folder').press('Enter')
    await expect(folder).toHaveValue('Этаж/3')
    await expect(browse).toBeFocused()
    expect(calls).toEqual([])
    expect(reads).toEqual([':0', ':100', 'Этаж:0', 'Этаж/3:0'])
    await button('Review copy').press('Enter')
    await expect(button('Confirm and create copy')).toBeVisible()
    await expect(editor.getByText(target, { exact: false })).toBeVisible()
    expect(calls).toEqual(['preview'])
    await editor.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: info.outputPath('review.png') })
  })

test('cancel a pending page, reject late data and keep manual input after denial', async ({
  page,
}) => {
  const { calls, folder, browse, button, editor } = await editDestination(page, 'light')
  let release!: () => void
  const gate = new Promise<void>((done) => {
    release = done
  })
  let count = 0
  await page.route(entries, async (r) => {
    if (++count === 1) {
      await gate
      await r.fulfill({ json: listing('', ['Old']) })
      return
    }
    if (count === 2) return r.fulfill({ status: 403 })
    return r.fulfill({ json: listing('', []) })
  })
  await folder.fill('Manual')
  await browse.press('Enter')
  await expect.poll(() => count).toBe(1)
  await button('Cancel browsing').press('Enter')
  await expect(browse).toBeFocused()
  await browse.press('Enter')
  await expect(editor.getByText(/Cannot list/)).toBeVisible()
  release()
  await button('Back to typing').press('Enter')
  await expect(browse).toBeFocused()
  await expect(folder).toHaveValue('Manual')
  await expect(button('Review copy')).toBeEnabled()
  await browse.press('Enter')
  await button('Use Shared root').press('Enter')
  await expect(folder).toHaveValue('/')
  await expect(browse).toBeFocused()
  await expect(button('Old')).toHaveCount(0)
  expect(count).toBe(3)
  expect(calls).toEqual([])
})

test('a different session cannot receive the pending folder list', async ({ page }) => {
  const { calls, browse, editor, button, folder } = await editDestination(page, 'dark')
  let id = 'owner'
  const requests: string[] = []
  await page.route('**/api/v1/session', (r) => {
    requests.push(id)
    return r.fulfill({ json: { id, role: 'admin' } })
  })
  await page.route(entries, (r) => {
    requests.push('list')
    id = 'other'
    return r.fulfill({ json: listing('', ['Private']) })
  })
  await browse.press('Enter')
  await expect(editor.getByText(/Cannot list/)).toBeVisible()
  await expect(button('Private')).toHaveCount(0)
  await expect(button('Use Shared root')).toHaveCount(0)
  await button('Back to typing').press('Enter')
  await expect(folder).toHaveValue('')
  expect(requests).toEqual(['owner', 'list', 'other'])
  expect(calls).toEqual([])
})

for (const theme of ['light', 'dark'] as const)
  for (const scale of ['normal', 'narrow', 'edge'])
    test('destination reflow ' + theme + ' ' + scale, async ({ baseURL }, info) => {
      const compact = info.project.name === 'compact'
      const type =
        scale === 'normal'
          ? info.project.name
          : scale === 'edge'
            ? compact
              ? 'small'
              : 'medium'
            : compact
              ? 'zoom'
              : 'root'
      const ctx = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        executablePath: process.env.USECLOUD_CHROMIUM,
        headless: true,
        viewport:
          scale === 'normal'
            ? info.project.use.viewport!
            : { width: type === 'medium' ? 768 : 320, height: 844 },
        baseURL,
        reducedMotion: 'reduce',
        locale: 'en-US',
        timezoneId: 'UTC',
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
        const { editor, picker, button, browse, calls } = await editDestination(page, theme)
        if (type === 'root')
          await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
        if (type === 'zoom')
          expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
        const names: string[] = []
        const long = 'Пример-'.repeat(10) + '2026'
        await page.route(entries, (r) => {
          const q = new URL(r.request().url()).searchParams
          names.push(q.get('q') ?? '')
          return r.fulfill({ json: listing('', [long]) })
        })
        await browse.press('Enter')
        const search = picker.getByRole('searchbox')
        await search.fill('2026')
        expect(names).toEqual([''])
        await search.press('Enter')
        await expect(button(long)).toBeVisible()
        await expect(picker.getByRole('heading')).toBeFocused()
        expect(names).toEqual(['', '2026'])
        for (const el of [picker, editor, button(long), button('Use Shared root'), search]) {
          expect(await el.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
        }
        await picker.evaluate((e) => e.scrollIntoView({ block: 'center' }))
        await page.screenshot({
          path: info.outputPath(type + '-' + theme + '.png'),
          animations: 'disabled',
        })
        const scan = await new AxeBuilder({ page }).analyze()
        expect(
          scan.violations
            .filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))
            .map((v) => v.id),
        ).toEqual([])
        await page.emulateMedia({ forcedColors: 'active' })
        await button(long).focus()
        await page.screenshot({
          path: info.outputPath(type + '-' + theme + '-forced.png'),
          animations: 'disabled',
        })
        await page.keyboard.press('Escape')
        await expect(browse).toBeFocused()
        expect(calls).toEqual([])
      } finally {
        await ctx.close()
      }
    })

test('a removed destination needs a fresh explicit preview after manual fallback', async ({
  page,
}) => {
  const { calls, browse, folder, button, editor } = await editDestination(page, 'light')
  const source = 'Documents/Scans/Receipt.pdf'
  await page.route(entries, (r) => r.fulfill({ json: listing('', []) }))
  await page.route('**/api/apps/files/restore-copy?*', (r) => {
    const params = Object.fromEntries(new URL(r.request().url()).searchParams)
    expect(params.mode).toBe('preview')
    expect(params.source).toBe(source)
    calls.push(params.target!)
    return r.fulfill({ status: calls.length === 1 ? 404 : 409 })
  })
  await folder.fill('Removed')
  await button('Review copy').press('Enter')
  await expect(editor.getByRole('alert')).toContainText('folder exists')
  await browse.press('Enter')
  await button('Use Shared root').press('Enter')
  await expect(browse).toBeFocused()
  expect(calls).toEqual(['Removed/Restored-Receipt.pdf'])
  await button('Review copy').press('Enter')
  await expect(editor.getByRole('alert')).toContainText('already uses')
  await expect(button('Confirm and create copy')).toHaveCount(0)
  expect(calls).toEqual(['Removed/Restored-Receipt.pdf', 'Restored-Receipt.pdf'])
})
