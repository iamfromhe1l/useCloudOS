import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { checkUploadReflow } from './upload-reflow'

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
      await checkUploadReflow(dialog, name === 'review' ? 'Create and upload' : 'Close')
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

test('identical receipt names stay bound to separate Shared paths after a lost reply', async ({
  page,
  colorScheme,
}, info) => {
  const dir = info.outputPath('Receipts')
  const base = 'Documents/Receipts'
  // Chromium omits disk-backed File bytes from route.request().postData().
  // Observe the actual File handed to XHR without replacing the transport.
  await page.addInitScript(() => {
    const send = XMLHttpRequest.prototype.send
    XMLHttpRequest.prototype.send = function (body) {
      if (body instanceof File) {
        const root = document.documentElement
        root.dataset.picked = JSON.stringify([
          ...JSON.parse(root.dataset.picked ?? '[]'),
          body.webkitRelativePath,
        ])
      }
      return send.call(this, body)
    }
  })
  const sent = new Set<string>()
  const made: string[] = []
  for (const name of ['June', 'July', 'Empty']) {
    await mkdir(join(dir, name), { recursive: true })
    if (name !== 'Empty') await writeFile(join(dir, name, 'чек.pdf'), name)
  }
  await page.route('**/api/apps/files/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === 'GET' && url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          maxUploadBytes: 1000,
          availableBytes: 10000,
          totalBytes: 20000,
        },
      })
    if (request.method() === 'GET' && url.pathname.endsWith('/entries')) {
      const path = url.searchParams.get('path')
      const entry = (name: string) => ({
        name,
        path: path ? path + '/' + name : name,
        kind: 'directory',
        size: 0,
        modifiedAt: '2026-01-01T00:00:00Z',
      })
      const entries = !path ? [entry('Documents')] : made.includes(base) ? [entry('Receipts')] : []
      return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    }
    if (request.method() === 'POST' && url.pathname.endsWith('/directories')) {
      const path = request.postDataJSON().path
      made.push(path)
      return route.fulfill({ status: 201, json: { path } })
    }
    expect(request.method()).toBe('PUT')
    expect(url.pathname).toBe('/api/apps/files/content')
    const path = url.searchParams.get('path')!
    expect(sent.has(path)).toBe(false)
    sent.add(path)
    if (sent.size === 2) return route.abort()
    return route.fulfill({ status: 204 })
  })
  await page.goto('/e2e/fixture.html?theme=' + colorScheme)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Documents').click()
  const dialog = page.getByRole('dialog')
  async function review() {
    await button('Upload folder').click()
    const picker = page.waitForEvent('filechooser')
    await button('Choose local folder').click()
    await (await picker).setFiles(dir)
    await expect(dialog.getByText(/Empty folders are omitted/)).toBeVisible()
    await expect(dialog.getByText(/2 files · 3 folders/)).toBeVisible()
    await expect(dialog.getByText(/Receipts\/Empty/)).toHaveCount(0)
    await expect(dialog.getByText('Destination: Shared storage / Documents')).toBeVisible()
  }
  await review()
  expect(made).toEqual([])
  expect(sent.size).toBe(0)
  await button('Create and upload').click()
  await expect(dialog.getByRole('status')).toContainText('Unknown result')
  expect(sent).toEqual(new Set([base + '/June/чек.pdf', base + '/July/чек.pdf']))
  const picked = await page.evaluate(() =>
    JSON.parse(document.documentElement.dataset.picked ?? '[]'),
  )
  expect(picked).toEqual([...sent].map((path) => path.slice('Documents/'.length)))
  const paths = [...sent.keys()]
  for (const [i, path] of paths.entries()) {
    const row = dialog.getByRole('listitem').filter({ hasText: path.slice('Documents/'.length) })
    await expect(row).toContainText(i === 0 ? 'Uploaded' : 'Unknown result')
  }
  await page.screenshot({ path: info.outputPath('receipts.png'), animations: 'disabled' })
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await button('Close').click()
  await review()
  await button('Create and upload').click()
  await expect(dialog.getByRole('status')).toContainText('Already exists')
  expect(made.sort()).toEqual([base, base + '/July', base + '/June'])
  expect(sent.size).toBe(2)
})
