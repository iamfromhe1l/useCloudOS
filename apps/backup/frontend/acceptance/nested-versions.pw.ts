import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, test } from '@playwright/test'

import { setup } from './diff-fixture'

for (const theme of ['dark', 'light'] as const)
  for (const scale of ['normal', 'edge', 'extra'])
    test('version finder ' + theme + ' ' + scale, async ({ baseURL }, info) => {
      const compact = info.project.name === 'compact'
      const type =
        scale === 'normal'
          ? info.project.name
          : scale === 'extra'
            ? compact
              ? 'small'
              : 'medium'
            : compact
              ? 'zoom'
              : 'root'
      const viewport =
        scale === 'normal'
          ? info.project.use.viewport!
          : type === 'medium'
            ? { width: 768, height: 1024 }
            : { width: 320, height: 844 }
      const ctx = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        executablePath: process.env.USECLOUD_CHROMIUM,
        headless: true,
        viewport,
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
        const { button, date } = await setup(page, theme)
        if (type === 'root')
          await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
        if (type === 'zoom')
          expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
        const region = page.getByRole('region', { name: 'File versions' })
        const shot = async (name: string) => {
          expect(await region.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
          await page.screenshot({
            path: info.outputPath(type + '-' + theme + '-' + name + '.png'),
            animations: 'disabled',
          })
        }
        const calls: string[] = []
        let status = 200
        const path = 'Документы/План.txt'
        await page.route('**/api/apps/backup/restore?*search=1*', async (r) => {
          const p = new URL(r.request().url()).searchParams
          const snapshot = p.get('snapshot')!
          calls.push(snapshot)
          expect(r.request().method()).toBe('GET')
          const scope = {
            plan: 'family',
            source: 'Documents',
            snapshot,
            revision: (snapshot === 'spring' ? 'a' : 'b').repeat(64),
          }
          expect(p.size).toBe(8)
          expect(Object.fromEntries(p)).toEqual({
            ...scope,
            q: 'план',
            file: '.',
            pick: '.',
            search: '1',
          })
          await r.fulfill({
            status: snapshot === 'spring' ? status : 200,
            json: {
              ...scope,
              query: 'план',
              complete: true,
              matches: [{ path, kind: 'file', size: 25 }],
            },
          })
        })
        await button('Find versions').press('Enter')
        const input = region.getByLabel('File name or path')
        await input.fill('план')
        for (const box of await region.getByRole('checkbox').all()) await box.press('Space')
        expect(calls).toEqual([])
        await region.evaluate((e) => e.scrollIntoView({ block: 'start' }))
        await shot('choose')
        await button('Search dates').press('Enter')
        const list = region.getByRole('list', { name: 'Versions by snapshot' })
        await expect(list.getByRole('button')).toHaveCount(2)
        expect(calls).toEqual(['autumn', 'spring'])
        await list.evaluate((e) => e.scrollIntoView({ block: 'start' }))
        await shot('versions')
        expect(
          (
            await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
              .analyze()
          ).violations.map((v) => v.id),
        ).toEqual([])
        const trigger = list.getByRole('button', { name: 'Restore as copy ' + path + ' · spring' })
        await trigger.press('Enter')
        const editor = region.getByRole('region', { name: 'Restore as a copy' })
        await expect(editor.getByLabel('Existing Shared folder')).toBeFocused()
        await expect(editor).toContainText('spring')
        await expect(editor).toContainText(path)
        await button('Close copy review').press('Enter')
        await expect(trigger).toBeFocused()
        await page.emulateMedia({ forcedColors: 'active' })
        await shot('forced')
        await page.emulateMedia({ forcedColors: 'none' })
        status = 403
        await button('Search dates').press('Enter')
        await expect(region.getByRole('status')).toContainText('Access denied.')
        await expect(list).toHaveCount(0)
        await date.selectOption('spring')
        await expect(input).toHaveCount(0)
        expect(calls).toEqual(['autumn', 'spring', 'autumn', 'spring'])
      } finally {
        await ctx.close()
      }
    })

test('cancel and retry stay explicit, including a failed second date', async ({ page }) => {
  const { button } = await setup(page, 'light')
  const calls: string[] = []
  let release!: () => void
  const hold = new Promise<void>((r) => {
    release = r
  })
  let status = 413
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.pathname.endsWith('/restore') || req.method() !== 'GET')
      calls.push(req.method() + ' ' + url.searchParams.get('snapshot'))
  })
  await page.route('**/api/apps/backup/restore?*search=1*', async (r) => {
    const p = new URL(r.request().url()).searchParams
    if (calls.length === 1) await hold
    const snapshot = p.get('snapshot')
    await r.fulfill({
      status: snapshot === 'spring' ? status : 200,
      json: {
        snapshot,
        plan: 'family',
        source: 'Documents',
        revision: p.get('revision'),
        query: 'notes',
        complete: true,
        matches: snapshot === 'spring' ? [] : [{ path: 'notes.txt', size: 0, kind: 'file' }],
      },
    })
  })
  await button('Find versions').press('Enter')
  const field = page.getByLabel('File name or path')
  await field.fill('notes')
  const area = page.getByRole('region', { name: 'File versions' })
  for (const box of await area.getByRole('checkbox').all()) await box.press('Space')
  await button('Search dates').press('Enter')
  await expect.poll(() => calls.length).toBe(1)
  await button('Cancel search').press('Enter')
  await expect(field).toBeFocused()
  release()
  await button('Search dates').press('Enter')
  await expect(area.getByRole('status')).toContainText('Search limit reached')
  await expect(area.getByText('notes.txt')).toHaveCount(0)
  status = 200
  await button('Retry search').press('Enter')
  await expect(area.getByText('No matching files in this snapshot.')).toBeVisible()
  const trigger = area.getByRole('button', { name: /Restore as copy notes/ })
  await trigger.press('Enter')
  await expect(area.getByLabel('Existing Shared folder')).toBeFocused()
  await button('Close copy review').press('Enter')
  await expect(trigger).toBeFocused()
  expect(calls).toEqual(['GET autumn', 'GET autumn', 'GET spring', 'GET autumn', 'GET spring'])
})
