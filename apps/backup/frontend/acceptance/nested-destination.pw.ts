import { expect, test } from '@playwright/test'

import { openSnapshot } from './nested-fixture'

test('choose an empty Shared destination from page two without writing', async ({ page }, info) => {
  const { calls } = await openSnapshot(page, info.project.name === 'compact' ? 'light' : 'dark')
  const reads: string[] = []
  await page.route('**/api/apps/files/entries?*', async (route) => {
    const req = route.request()
    expect(req.method()).toBe('GET')
    const q = new URL(req.url()).searchParams
    expect(q.get('hidden')).toBe('0')
    expect(q.get('limit')).toBe('100')
    const path = q.get('path')
    const offset = Number(q.get('offset'))
    reads.push(path + ':' + offset)
    const names = path
      ? []
      : offset
        ? ['Этаж']
        : Array.from({ length: 100 }, (_, i) => 'Folder ' + i)
    await route.fulfill({
      json: {
        entries: names.map((name) => ({ name, kind: 'directory', path: name })),
        limit: 100,
        total: path ? 0 : 101,
        offset,
      },
    })
  })
  await page.getByRole('button', { name: 'Restore as a copy: Receipt.pdf' }).press('Enter')
  const region = page.getByRole('region', { name: 'Restore as a copy' })
  const button = (name: string) => region.getByRole('button', { name, exact: true })
  const folder = region.getByLabel('Existing Shared folder')
  await expect(folder).toBeFocused()
  expect(reads).toEqual([])
  await button('Browse Shared').press('Enter')
  await button('Next').press('Enter')
  await button('Этаж').press('Enter')
  await expect(button('Use this folder')).toBeVisible()
  await button('Use this folder').press('Enter')
  await expect(folder).toHaveValue('Этаж')
  await expect(button('Browse Shared')).toBeFocused()
  expect(calls).toEqual([])
  expect(reads).toEqual([':0', ':100', 'Этаж:0'])
  await region.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await page.screenshot({ path: info.outputPath('selected.png') })
})
