import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const contents = new Map([
  ['Notes.txt', 'first contents'],
  ['Отчёт.txt', 'данные'],
])
const entries = Array.from(contents, ([name, body]) => ({
  name,
  path: name,
  kind: 'file',
  size: Buffer.byteLength(body),
  modifiedAt: '2024-01-02T00:00:00Z',
}))

function localEntries(zip: Buffer) {
  const result = new Map<string, string>()
  let offset = 0
  while (zip.readUInt32LE(offset) === 0x04034b50) {
    const size = zip.readUInt32LE(offset + 18)
    const start = offset + 30
    const nameEnd = start + zip.readUInt16LE(offset + 26)
    const bodyStart = nameEnd + zip.readUInt16LE(offset + 28)
    const bodyEnd = bodyStart + size
    result.set(zip.toString('utf8', start, nameEnd), zip.toString('utf8', bodyStart, bodyEnd))
    offset = bodyEnd
  }
  expect(zip.readUInt32LE(offset)).toBe(0x02014b50)
  return result
}

test('saves a byte-correct selection ZIP for a read-only user and refuses a partial download', async ({
  page,
  colorScheme,
}) => {
  const requested: string[] = []
  let unavailable = false
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    expect(route.request().method()).toBe('GET')
    if (url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: false,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    if (url.pathname.endsWith('/entries'))
      return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    const key = url.searchParams.get('path') ?? ''
    requested.push(key)
    const data = contents.get(key)
    if (!data || (unavailable && key === 'Отчёт.txt')) return route.fulfill({ status: 404 })
    return route.fulfill({ body: data, headers: { 'content-type': 'application/octet-stream' } })
  })
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('Notes.txt')).toBeVisible()
  await button('Select items').click()
  await button('Notes.txt').click()
  await button('Отчёт.txt').click()
  await button('Download ZIP').click()
  const modal = page.getByRole('dialog', { name: 'Download selection as ZIP' })
  await expect(modal.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  expect(requested).toEqual([])
  await modal.getByRole('button', { name: 'Prepare ZIP' }).click()
  await expect(modal.getByRole('status')).toHaveText('ZIP ready to save.')
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-3-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  const saved = page.waitForEvent('download')
  await modal.getByRole('button', { name: 'Save ZIP' }).click()
  const download = await saved
  expect(download.suggestedFilename()).toBe('files-selection.zip')
  expect(localEntries(await readFile(await download.path()))).toEqual(contents)
  await modal.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(button('Download ZIP')).toBeFocused()

  unavailable = true
  await button('Download ZIP').click()
  await modal.getByRole('button', { name: 'Prepare ZIP' }).click()
  await expect(modal.getByRole('alert')).toContainText('No archive created')
  await expect(modal.getByRole('button', { name: 'Save ZIP' })).toHaveCount(0)
})
