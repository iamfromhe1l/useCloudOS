import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, type Page, test } from '@playwright/test'

import { setup } from './diff-fixture'
for (const theme of ['light', 'dark'] as const)
  for (const scale of ['normal', 'narrow'])
    test('search reflow ' + theme + ' ' + scale, async ({ baseURL }, info) => {
      const compact = info.project.name === 'compact'
      const type = scale === 'normal' ? info.project.name : compact ? 'zoom' : 'root'
      const ctx = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        executablePath: process.env.USECLOUD_CHROMIUM,
        headless: true,
        viewport: scale === 'normal' ? info.project.use.viewport! : { width: 320, height: 844 },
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
        const { button } = await setup(page, theme)
        if (type === 'root')
          await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
        if (type === 'zoom')
          expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
        const requests: string[] = []
        await page.route('**/api/apps/backup/restore?*search=1*', async (r) => {
          requests.push(r.request().url())
          expect(r.request().method()).toBe('GET')
          const p = new URL(r.request().url()).searchParams
          expect(p.size).toBe(8)
          expect(Object.fromEntries(p)).toEqual({
            ...scope,
            q: 'план',
            search: '1',
            file: '.',
            pick: '.',
          })
          await r.fulfill({ json: answer })
        })
        const panel = page.getByRole('region', { name: 'Snapshot contents' })
        const shot = async (name: string) => {
          expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
          await page.screenshot({
            path: info.outputPath(type + '-' + theme + '-' + name + '.png'),
            animations: 'disabled',
          })
        }
        await panel.evaluate((e) => e.scrollIntoView({ block: 'start' }))
        await shot('after')
        await button('Search snapshot').press('Enter')
        await page.getByLabel('Name or path').fill('план')
        expect(requests).toHaveLength(0)
        await button('Search').press('Enter')
        const results = page.getByRole('list', { name: 'Search results' })
        await expect(results.getByRole('button', { name: /^Restore as copy / })).toHaveCount(2)
        await results.evaluate((e) => e.scrollIntoView({ block: 'center' }))
        await shot('results')
        expect(
          (
            await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
              .analyze()
          ).violations.map((v) => v.id),
        ).toEqual([])
        const folder = results.getByRole('button', { name: 'Open folder Планы' })
        await folder.press('Enter')
        await expect(panel.getByText('Folder exceeds the 8 MiB file limit.')).toBeVisible()
        await expect(panel.getByRole('button', { name: 'Download folder TAR' })).toHaveCount(0)
        await button('Back to results').press('Enter')
        await expect(folder).toBeFocused()
        const trigger = results.getByRole('button', { name: 'Restore as copy Б/План.txt' })
        await trigger.press('Enter')
        const editor = page.getByRole('region', { name: 'Restore as a copy' })
        await expect(editor.getByLabel('Existing Shared folder')).toBeFocused()
        await expect(editor).toContainText('Б/План.txt')
        await page.emulateMedia({ forcedColors: 'active' })
        await button('Close copy review').press('Enter')
        await expect(trigger).toBeFocused()
        await shot('forced')
        expect(requests).toHaveLength(1)
        await page.emulateMedia({ forcedColors: 'none' })
        await checkSearchFocus(page)
      } finally {
        await ctx.close()
      }
    })
const scope = { plan: 'family', source: 'Documents', revision: 'b'.repeat(64), snapshot: 'autumn' }
const answer = {
  ...scope,
  query: 'план',
  complete: true,
  matches: [
    { path: 'А/План.txt', kind: 'file', size: 0 },
    { path: 'Б/План.txt', kind: 'file', size: 25 },
    { path: 'Планы', kind: 'directory', size: 0 },
    { path: 'Планы/План.pdf', kind: 'file', size: 9000000 },
  ],
}
test('search is explicit, rejects incomplete or denied reports and forgets cancelled or stale replies', async ({
  page,
}) => {
  const { button, date } = await setup(page, 'light')
  const search = button('Search')
  const input = page.getByLabel('Name or path')
  const panel = page.getByRole('region', { name: 'Snapshot search' })
  const calls: string[] = []
  let release!: () => void
  let hold: Promise<void> | undefined
  let code = 200
  let value: unknown = { ...answer, query: 'abc', matches: [] }
  await page.route('**/api/apps/backup/restore?*search=1*', async (r) => {
    calls.push(r.request().url())
    const json = value
    if (hold) await hold
    await r.fulfill({ status: code, json })
  })
  await button('Search snapshot').press('Enter')
  await input.fill('    ')
  await expect(search).toBeDisabled()
  await input.fill('abc')
  expect(calls).toHaveLength(0)
  await input.press('Enter')
  await expect(panel.getByText('No matches in this snapshot.')).toBeVisible()
  await input.fill('план')
  await expect(panel.getByText('No matches in this snapshot.')).toHaveCount(0)
  value = answer
  await search.click()
  await expect(panel.getByRole('list')).toBeVisible()
  for (const status of [403, 413, 409, 422, 504, 503, 200]) {
    code = status
    value = { ...answer, complete: false }
    await search.click()
    await expect(panel.getByRole('alert')).toBeVisible()
    await expect(panel.getByRole('list')).toHaveCount(0)
    await expect(panel.getByText('No matches in this snapshot.')).toHaveCount(0)
  }
  expect(calls).toHaveLength(9)
  value = answer
  for (const change of [false, true]) {
    hold = new Promise<void>((r) => {
      release = r
    })
    await search.click()
    await expect.poll(() => calls.length).toBe(change ? 11 : 10)
    if (change) await date.selectOption('spring')
    else await button('Cancel search').press('Enter')
    release()
    if (change) await expect(panel).toHaveCount(0)
    else await expect(search).toBeEnabled()
    await expect(page.getByRole('list', { name: 'Search results' })).toHaveCount(0)
  }
  expect(calls).toHaveLength(11)
})
test('decomposed literal opens the original path without reading or writing', async ({ page }) => {
  const { button } = await setup(page, 'dark')
  const query = 'E\u0301',
    path = 'a/e\u0301.txt'
  const requests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.endsWith('/restore') || request.method() !== 'GET')
      requests.push(request.method() + ' ' + url.pathname)
  })
  await page.route('**/api/apps/backup/restore?*search=1*', async (r) => {
    expect(new URL(r.request().url()).searchParams.get('q')).toBe(query)
    await r.fulfill({
      json: { ...scope, query, complete: true, matches: [{ path, kind: 'file', size: 25 }] },
    })
  })
  await button('Search snapshot').press('Enter')
  await page.getByLabel('Name or path').fill(query)
  await button('Search').press('Enter')
  const list = page.getByRole('list', { name: 'Search results' })
  await expect(list).toBeVisible()
  expect(await list.locator('bdi').textContent()).toBe(path)
  const trigger = list.getByRole('button')
  await trigger.press('Enter')
  const editor = page.getByRole('region', { name: 'Restore as a copy' })
  await expect(editor.getByLabel('Existing Shared folder')).toBeFocused()
  expect(await editor.textContent()).toContain(path)
  await button('Close copy review').press('Enter')
  await expect(trigger).toBeFocused()
  expect(requests).toEqual(['GET /api/apps/backup/restore'])
})

async function checkSearchFocus(page: Page) {
  const field = page.getByLabel('Name or path')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const cancel = button('Cancel search')
  const area = page.getByRole('region', { name: 'Snapshot search' })
  for (const step of ['cancel', '413', 'move', 'network']) {
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let started!: () => void
    const sent = new Promise<void>((resolve) => {
      started = resolve
    })
    await page.route(
      '**/api/apps/backup/restore?*search=1*',
      async (r) => {
        started()
        await held
        if (step === 'network') await r.abort()
        else await r.fulfill({ status: 413, json: {} })
      },
      { times: 1 },
    )
    await button('Search').press('Enter')
    await sent
    await expect(cancel).toBeVisible()
    if (step === 'cancel') await cancel.press('Enter')
    if (step === 'move') await button('Notes').focus()
    if (step === 'network') await cancel.focus()
    release()
    await expect(cancel).toHaveCount(0)
    if (step !== 'cancel') await expect(area.getByRole('alert')).toBeVisible()
    await expect
      .soft(step === 'move' ? button('Notes') : field, step)
      .toBeFocused({ timeout: 1000 })
  }
}
