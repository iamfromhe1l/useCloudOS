import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { crc32 } from '../src/features/download-selection/zip-store'
import { mockApi, openFiles } from './files-fixtures'

test('Shared folder ZIP is explicit and verified before separate save', async ({
  page,
  colorScheme,
}, info) => {
  await mockApi(page)
  // Go 1.27.5 archive/zip.CreateHeader, Store, ModifiedDate 33.
  // Projects/, Projects/Empty/, Projects/Notes.txt containing the single byte 97.
  const body = Buffer.from(
    'UEsDBBQAAAAAAAAAIQAAAAAAAAAAAAAAAAAJAAAAUHJvamVjdHMvUEsDBBQAAAAAAAAAIQAAAAAAAAAAAAAAAAAPAAAAUHJvamVjdHMvRW1wdHkvUEsDBBQACAAAAAAAIQAAAAAAAAAAAAAAAAASAAAAUHJvamVjdHMvTm90ZXMudHh0YVBLBwhDvrfoAQAAAAEAAABQSwECFAAUAAAAAAAAACEAAAAAAAAAAAAAAAAACQAAAAAAAAAAAAAAAAAAAAAAUHJvamVjdHMvUEsBAhQAFAAAAAAAAAAhAAAAAAAAAAAAAAAAAA8AAAAAAAAAAAAAAAAAJwAAAFByb2plY3RzL0VtcHR5L1BLAQIUABQACAAAAAAAIQBDvrfoAQAAAAEAAAASAAAAAAAAAAAAAAAAAFQAAABQcm9qZWN0cy9Ob3Rlcy50eHRQSwUGAAAAAAMAAwC0AAAAlQAAAAAA',
    'base64',
  )
  const calls: unknown[] = []
  let downloads = 0
  page.on('download', () => downloads++)
  await page.route('**/api/apps/files/archive', async (route) => {
    const req = route.request()
    expect(req.method()).toBe('POST')
    calls.push(req.postDataJSON())
    if (calls.length === 1) return route.fulfill({ status: 409 })
    return route.fulfill({
      body,
      headers: {
        'content-type': 'application/zip',
        'content-disposition': 'attachment; filename="folder.zip"',
        'content-length': String(body.length),
        'x-archive-bytes': '1',
        'x-archive-files': '1',
        'x-archive-folders': '1',
        'x-archive-crc32': String(crc32(body)),
      },
    })
  })
  await openFiles(page, colorScheme ?? undefined)
  await page.getByRole('button', { name: 'Actions for Projects', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  const trigger = page.getByRole('button', { name: 'Download folder' })
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Download folder' })
  const capture = async (name: string) => {
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
    expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
    expect(
      (
        await new AxeBuilder({ page })
          .include('usecloud-files-v0-7-0')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([])
  }
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  const hidden = dialog.getByRole('checkbox')
  await expect(hidden).toBeFocused()
  await expect(hidden).not.toBeChecked()
  await capture('scope')
  expect(calls).toHaveLength(0)
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused()
  await page.keyboard.press('Tab')
  const go = dialog.getByRole('button', { name: 'Prepare ZIP' })
  await expect(go).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByText(/folder changed/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Save ZIP' })).toHaveCount(0)
  await capture('changed')
  await hidden.press('Space')
  await go.press('Enter')
  const save = dialog.getByRole('button', { name: 'Save ZIP' })
  await expect(save).toBeFocused()
  expect(calls).toEqual([false, true].map((hidden) => ({ folder: { path: 'Projects', hidden } })))
  expect(downloads).toBe(0)
  await capture('ready')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await save.scrollIntoViewIfNeeded()
  await expect(save).toBeInViewport()
  await capture('root200')
  const download = page.waitForEvent('download')
  await save.press('Enter')
  const file = await download
  expect(file.suggestedFilename()).toBe('folder.zip')
  expect(await readFile(await file.path())).toEqual(body)
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  expect(downloads).toBe(1)
})

test('cancelling a pending folder request never starts a download', async ({
  page,
  colorScheme,
}) => {
  await mockApi(page)
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let calls = 0
  let downloads = 0
  page.on('download', () => downloads++)
  await page.route('**/api/apps/files/archive', async (route) => {
    calls++
    await pending
    await route.fulfill({ status: 403 })
  })
  await openFiles(page, colorScheme ?? undefined)
  await page.getByRole('button', { name: 'Actions for Projects', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Download folder' }).press('Enter')
  await page.getByRole('button', { name: 'Prepare ZIP' }).press('Enter')
  await expect.poll(() => calls).toBe(1)
  const cancel = page.getByRole('button', { name: 'Cancel preparation' })
  await expect(cancel).toBeFocused()
  await cancel.press('Enter')
  release()
  await expect(page.getByText('Preparation cancelled.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save ZIP' })).toHaveCount(0)
  expect(downloads).toBe(0)
  expect(calls).toBe(1)
})
