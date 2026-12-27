import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const mode of [
  'success',
  'conflict',
  'unknown',
  'stop',
  'denied',
  'readonly',
  'cancel',
  'unsupported',
]) {
  test('Shared folder upload ' + mode, async ({ page, colorScheme }, info) => {
    const writes: string[] = []
    const held = Promise.withResolvers<void>()
    const checks: string[] = []
    if (mode === 'unsupported')
      await page.addInitScript(() =>
        Reflect.deleteProperty(HTMLInputElement.prototype, 'webkitdirectory'),
      )
    await page.route('**/api/apps/files/**', async (route) => {
      const req = route.request()
      const url = new URL(req.url())
      const path = url.searchParams.get('path') ?? ''
      if (req.method() === 'GET' && url.pathname.endsWith('/root'))
        return route.fulfill({
          json: {
            name: 'Shared storage',
            writable: true,
            maxUploadBytes: 10000,
            availableBytes: 100000,
            totalBytes: 200000,
          },
        })
      if (req.method() === 'GET' && url.pathname.endsWith('/entries')) {
        const entry = (name: string) => ({
          name,
          path: path ? path + '/' + name : name,
          kind: 'directory',
          size: 0,
          modifiedAt: '2026-01-01T00:00:00Z',
        })
        if (url.searchParams.has('q')) {
          checks.push(path + ':' + url.searchParams.get('hidden') + ':' + url.searchParams.get('q'))
          if (mode === 'denied') return route.fulfill({ status: 403, json: {} })
        }
        const entries = !path ? [entry('Documents')] : mode === 'conflict' ? [entry('Trip')] : []
        return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
      }
      if (req.method() === 'POST' && url.pathname.endsWith('/directories')) {
        const folder = req.postDataJSON().path
        writes.push(folder)
        return route.fulfill({ status: 201, json: { path: folder } })
      }
      writes.push(req.method() + ' ' + url.pathname + ' ' + path)
      if (mode === 'unknown') return route.abort()
      if (mode === 'stop') {
        await held.promise
        return route.abort()
      }
      return route.fulfill({ status: 204 })
    })
    await page.goto(
      '/e2e/fixture.html?theme=' + colorScheme + (mode === 'readonly' ? '&readonly' : ''),
    )
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Documents').click()
    const trigger = button('Upload folder')
    if (mode === 'readonly') {
      await expect(button('Upload files')).toBeDisabled()
      await expect(trigger).toHaveCount(0)
      expect(writes).toEqual([])
      return
    }
    await expect(trigger).toBeEnabled()
    await trigger.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Destination: Shared storage / Documents')).toBeVisible()
    if (mode === 'unsupported') {
      await expect(dialog.getByText(/Folder selection is unavailable/)).toBeVisible()
      expect(writes).toEqual([])
      return
    }
    const dir = info.outputPath('Trip')
    const folder = join(dir, 'Day 1', 'Lake', 'Evening')
    await mkdir(folder, { recursive: true })
    for (const name of ['a.txt', 'b.txt']) await writeFile(join(folder, name), 'view')
    const chooser = page.waitForEvent('filechooser')
    await button('Choose local folder').press('Enter')
    await (await chooser).setFiles(dir)
    await expect(dialog.getByText(/2 files · 4 folders · 8 B/)).toBeVisible()
    expect(writes).toEqual([])
    async function capture(name: string) {
      const scan = await new AxeBuilder({ page })
        .include('usecloud-files-v0-7-0')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(scan.violations).toEqual([])
      await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
    }
    if (mode === 'cancel') {
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
      expect(writes).toEqual([])
      return
    }
    if (mode === 'success') await capture('review')
    await button('Create and upload').press('Enter')
    if (mode === 'stop') {
      await expect.poll(() => writes.length).toBe(5)
      await button('Stop upload').press('Enter')
      held.resolve()
    }
    await expect(button('Close')).toBeFocused()
    expect(checks).toEqual(['Documents:1:Trip'])
    if (mode === 'conflict' || mode === 'denied') {
      expect(writes).toEqual([])
      await expect(dialog.getByRole('status')).toContainText(
        mode === 'conflict' ? 'Already exists' : 'unavailable',
      )
      return
    }
    const root = 'Documents/Trip'
    const nested = root + '/Day 1/Lake/Evening'
    expect(writes.slice(0, 4)).toEqual([root, root + '/Day 1', root + '/Day 1/Lake', nested])
    const prefix = 'PUT /api/apps/files/content ' + nested + '/'
    await expect(dialog.getByText('Created', { exact: true })).toHaveCount(4)
    if (mode === 'success') {
      expect(writes.slice(4).sort()).toEqual([prefix + 'a.txt', prefix + 'b.txt'])
      await expect(dialog.getByText('Uploaded', { exact: true })).toHaveCount(2)
    } else {
      await expect(dialog.getByRole('status')).toContainText('Unknown result')
      await expect(dialog.getByText('Not sent')).toBeVisible()
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      if (mode === 'unknown') await capture('partial')
      expect(writes).toHaveLength(5)
    }
    await button('Close').press('Enter')
    await expect(trigger).toBeFocused()
  })
}
