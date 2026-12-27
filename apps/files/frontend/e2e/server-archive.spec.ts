import { readFile } from 'node:fs/promises'
import { crc32 } from 'node:zlib'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { buildStoredZip } from '../src/features/download-selection/zip-store'

test('reviews and saves one Shared server archive or fails closed', async ({
  page,
  colorScheme,
}, info) => {
  const files = ['notes.txt', '夏.bin'].map((name) => ({
    name,
    path: name,
    size: 2,
    kind: 'file',
    modifiedAt: '2026-01-01T10:00:00Z',
  }))
  const body = Buffer.from(
    await buildStoredZip(
      files.map(({ name }) => ({ name, bytes: new Uint8Array([0, 255]) })),
    ).arrayBuffer(),
  )
  const calls: string[] = []
  let mode = 'old'
  let downloads = 0
  page.on('download', () => downloads++)
  const release = Promise.withResolvers<void>()
  await page.route('**/api/apps/files/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() === 'GET' && url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: false,
          availableBytes: 100,
          totalBytes: 200,
          maxUploadBytes: 100,
        },
      })
    if (req.method() === 'GET' && url.pathname.endsWith('/entries'))
      return route.fulfill({ json: { entries: files, total: 2, offset: 0, limit: 100 } })
    calls.push(mode)
    expect(url.pathname).toBe('/api/apps/files/archive')
    expect(req.method()).toBe('POST')
    expect(req.postDataJSON()).toEqual({ files: files.map(({ path, size }) => ({ path, size })) })
    if (mode === 'old') return route.fulfill({ status: 404 })
    if (mode === 'cancel') {
      await release.promise
      return route.abort()
    }
    return route.fulfill({
      body,
      headers: {
        'content-type': 'application/zip',
        'content-length': String(body.length),
        'x-archive-crc32': String(crc32(body)),
      },
    })
  })
  await page.goto('/e2e/fixture.html?readonly=1&theme=' + colorScheme)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  for (const name of ['Select items', 'notes.txt', '夏.bin', 'Download ZIP'])
    await button(name).press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  const toggle = dialog.getByRole('checkbox', { name: /Prepare on the server/ })
  await expect(toggle).toBeFocused()
  await page.keyboard.press('Space')
  await expect(toggle).toBeChecked()
  expect(calls).toEqual([])
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  if (process.env.ARCHIVE_CAPTURE)
    await page.screenshot({ path: process.env.ARCHIVE_CAPTURE + '/' + info.project.name + '.png' })
  await button('Prepare ZIP').press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('unavailable')
  await expect(button('Save ZIP')).toHaveCount(0)
  mode = 'cancel'
  await button('Prepare ZIP').press('Enter')
  await expect.poll(() => calls.length).toBe(2)
  await expect(button('Cancel preparation')).toBeFocused()
  await page.keyboard.press('Enter')
  release.resolve()
  await expect(dialog.getByRole('status')).toHaveText('Preparation cancelled.')
  await expect(button('Save ZIP')).toHaveCount(0)
  mode = 'success'
  await button('Prepare ZIP').press('Enter')
  await expect(button('Save ZIP')).toBeFocused()
  expect(downloads).toBe(0)
  const download = page.waitForEvent('download')
  await page.keyboard.press('Enter')
  expect(await readFile(await (await download).path())).toEqual(body)
  expect(calls).toEqual(['old', 'cancel', 'success'])
  await page.keyboard.press('Escape')
  await expect(button('Download ZIP')).toBeFocused()
})
