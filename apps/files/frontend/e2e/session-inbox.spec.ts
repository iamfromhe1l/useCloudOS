import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('collect and review Shared documents without overwriting or keeping a shortcut across areas', async ({
  page,
  colorScheme,
}, info) => {
  const files = new Set(['Archive/A.txt', 'Intake/A.txt', 'B.txt'])
  const writes: string[] = []
  await page.route('**/api/apps/files/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    const path = url.searchParams.get('path') ?? ''
    if (req.method() === 'GET') {
      if (url.pathname.endsWith('/root'))
        return route.fulfill({
          json: {
            name: 'Shared storage',
            writable: true,
            totalBytes: 2048,
            availableBytes: 1024,
            maxUploadBytes: 1024,
          },
        })
      if (url.pathname.endsWith('/entries')) {
        const names = [
          ...(!path ? ['Archive', 'Intake'] : []),
          ...[...files].filter((f) => f.slice(0, Math.max(f.lastIndexOf('/'), 0)) === path).sort(),
        ]
        const entries = names
          .filter((f) => f.includes(url.searchParams.get('q') ?? ''))
          .map((f) => ({
            path: f,
            name: f.split('/').at(-1),
            kind: files.has(f) ? 'file' : 'directory',
            size: 5,
            modifiedAt: '2026-12-10T12:00:00Z',
          }))
        return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
      }
      if (url.pathname.endsWith('/content') && files.has(path))
        return route.fulfill({ body: 'draft', contentType: 'text/plain' })
      if (url.pathname.includes('/family')) return route.fulfill({ status: 403 })
    }
    if (req.method() === 'PUT' && url.pathname.endsWith('/content')) {
      writes.push('upload ' + path)
      expect(req.postData()).toBe('draft')
      files.add(path)
      return route.fulfill({ status: 204 })
    }
    if (req.method() === 'POST' && url.pathname.endsWith('/move')) {
      const { source, target } = req.postDataJSON()
      writes.push(source + ' -> ' + target)
      if (files.has(target))
        return route.fulfill({ status: 409, json: { error: { code: 'ALREADY_EXISTS' } } })
      expect(files.delete(source)).toBeTruthy()
      files.add(target)
      return route.fulfill({ status: 204 })
    }
    throw Error(req.method() + ' ' + url.pathname)
  })
  await page.goto('/e2e/fixture.html?family&theme=' + colorScheme)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const press = async (name: string) => {
    await expect(button(name)).toBeEnabled()
    await button(name).press('Enter')
  }
  const dialog = page.getByRole('dialog')
  const choose = async (name: string) => {
    const item = dialog.getByRole('button', { name, exact: true })
    await expect(item).toBeEnabled()
    await item.press('Enter')
  }
  const capture = async (step: string) => {
    if (process.env.FILES_INBOX_EVIDENCE)
      await page.screenshot({
        path: process.env.FILES_INBOX_EVIDENCE + '/' + info.project.name + '-' + step + '.png',
        animations: 'disabled',
      })
  }
  await press('Intake')
  await expect(button('A.txt')).toBeVisible()
  await press('View')
  await page.getByRole('menuitem', { name: 'Use this folder as session inbox' }).press('Enter')
  await expect(button('View')).toBeFocused()
  await expect(button('Refresh inbox')).toBeVisible()
  expect(writes).toEqual([])
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'C.txt', mimeType: 'text/plain', buffer: Buffer.from('draft') })
  await expect(dialog.getByText(/Upload complete/)).toBeVisible()
  await choose('Close')
  await press('Up one folder')
  for (const name of ['Select items', 'B.txt', 'Move to…']) await press(name)
  await choose('Choose session inbox: Intake')
  await choose('Review move here')
  await expect(dialog.getByText('To: Shared storage / Intake')).toBeVisible()
  expect(writes).toEqual(['upload Intake/C.txt'])
  await choose('Move 1 item')
  await expect(dialog.getByRole('status')).toHaveText('1 of 1 moved')
  await choose('Close')
  await press('Review inbox')
  await expect(button('B.txt')).toBeVisible()
  const query = page.getByRole('textbox', { name: 'Search this folder' })
  await query.fill('B.txt')
  await query.press('Enter')
  await expect(button('A.txt')).toHaveCount(0)
  await press('Show from start')
  await expect(query).toHaveValue('')
  await expect(button('A.txt')).toBeVisible()
  await expect(button('C.txt')).toBeVisible()
  await button('Refresh inbox').scrollIntoViewIfNeeded()
  await capture('review')
  const result = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(result.violations).toEqual([])
  for (const name of ['Select items', 'A.txt', 'B.txt', 'Move to…']) await press(name)
  await choose('Up one folder')
  await choose('Archive')
  await choose('Review move here')
  await choose('Move 2 items')
  await expect(dialog.getByRole('status')).toHaveText('1 of 2 moved')
  await expect(dialog.getByText('Skipped — name already exists')).toBeVisible()
  await capture('results')
  await choose('Close')
  await expect(button('A.txt')).toBeVisible()
  await expect(button('B.txt')).toHaveCount(0)
  await press('Clear shortcut')
  await expect(page.getByRole('region', { name: 'File selection' })).toHaveCount(0)
  await expect(button('Intake')).toBeFocused()
  await press('View')
  await page.getByRole('menuitem', { name: 'Use this folder as session inbox' }).press('Enter')
  await expect(button('Refresh inbox')).toBeVisible()
  await press('My files')
  await press('Shared storage')
  await expect(button('Intake')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Session inbox' })).toHaveCount(0)
  expect(writes).toEqual([
    'upload Intake/C.txt',
    'B.txt -> Intake/B.txt',
    'Intake/A.txt -> Archive/A.txt',
    'Intake/B.txt -> Archive/B.txt',
  ])
})
