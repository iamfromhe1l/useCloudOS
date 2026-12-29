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
  const entriesReady = Promise.withResolvers<void>()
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
    if (req.method() === 'GET' && url.pathname.endsWith('/entries')) {
      await entriesReady.promise
      return route.fulfill({ json: { entries: files, total: 2, offset: 0, limit: 100 } })
    }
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
  const select = button('Select items')
  await expect(select).toBeDisabled()
  entriesReady.resolve()
  // press() does not wait for a disabled button to become actionable.
  await expect(select).toBeEnabled()
  await select.press('Enter')
  await expect(select).toHaveAttribute('aria-pressed', 'true')
  for (const { name } of files) {
    const entry = button(name)
    await expect(entry).toBeEnabled()
    await entry.press('Enter')
    await expect(entry).toHaveAttribute('aria-pressed', 'true')
  }
  await expect(button('Download ZIP')).toBeEnabled()
  await button('Download ZIP').press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  const toggle = dialog.getByRole('checkbox', { name: /Prepare on the server/ })
  await expect(toggle).toBeFocused()
  await page.keyboard.press('Space')
  await expect(toggle).toBeChecked()
  expect(calls).toEqual([])
  const checkAccessibility = async () => {
    const axe = await new AxeBuilder({ page })
      .include('usecloud-files-v0-7-0')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(axe.violations).toEqual([])
  }
  await checkAccessibility()
  const limit = dialog.getByText('Up to 10 files · 32 MiB total', { exact: true })
  await expect(limit).toBeVisible()
  const capture = async (state: string) => {
    if (process.env.ARCHIVE_CAPTURE)
      await page.screenshot({
        path:
          process.env.ARCHIVE_CAPTURE +
          '/' +
          info.project.name +
          (state ? '-' + state : '') +
          '.png',
        animations: 'disabled',
      })
  }
  await capture('')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await expect(dialog.getByRole('list')).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button('Prepare ZIP')).toBeFocused()
  await expect(button('Prepare ZIP')).toBeInViewport({ ratio: 0.99 })
  await expect(limit).toBeInViewport()
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await checkAccessibility()
  await capture('zoom')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = ''
  })
  await button('Prepare ZIP').press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('unavailable')
  await expect(button('Save ZIP')).toHaveCount(0)
  await capture('error')
  mode = 'cancel'
  await button('Prepare ZIP').press('Enter')
  await expect.poll(() => calls.length).toBe(2)
  await expect(button('Cancel preparation')).toBeFocused()
  await expect(dialog.getByRole('status')).toHaveText('Preparing ZIP on the server…')
  await expect(button('Save ZIP')).toHaveCount(0)
  await capture('pending')
  await page.keyboard.press('Enter')
  release.resolve()
  await expect(dialog.getByRole('status')).toHaveText('Preparation cancelled.')
  await expect(button('Save ZIP')).toHaveCount(0)
  await capture('cancelled')
  mode = 'success'
  await button('Prepare ZIP').press('Enter')
  await expect(button('Save ZIP')).toBeFocused()
  await expect(dialog.getByRole('status')).toHaveText('ZIP ready to save.')
  await capture('ready')
  expect(downloads).toBe(0)
  const download = page.waitForEvent('download')
  await page.keyboard.press('Enter')
  expect(await readFile(await (await download).path())).toEqual(body)
  expect(calls).toEqual(['old', 'cancel', 'success'])
  await page.keyboard.press('Escape')
  await expect(button('Download ZIP')).toBeFocused()
})
