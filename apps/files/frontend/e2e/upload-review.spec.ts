import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { checkUploadReflow } from './upload-reflow'

test('reviews partial uploads and only retries a missing original after a second check', async ({
  page,
  context,
  colorScheme,
}, info) => {
  const writes: string[] = []
  const names = ['existing.txt']
  let fail = false
  let writable = true
  let hold = false
  const release = Promise.withResolvers<void>()
  await page.route('**/api/apps/files/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === 'PUT') {
      const name = url.searchParams.get('path')!
      writes.push(name + ':' + request.postData())
      if (names.includes(name))
        return route.fulfill({ status: 409, json: { error: { message: 'Name already exists' } } })
      names.push(name)
      if (name === 'lost.txt') {
        await release.promise
        return route.fulfill({ status: 204 })
      }
      return route.fulfill({ status: 204 })
    }
    if (url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable,
          maxUploadBytes: 1024,
          availableBytes: 1024,
          totalBytes: 2048,
        },
      })
    if (url.pathname.endsWith('/entries')) {
      if (url.searchParams.get('hidden') === '1') {
        if (fail) return route.fulfill({ status: 503, json: { error: { message: 'Unavailable' } } })
        if (hold) names.push('late.txt')
      }
      return route.fulfill({
        json: {
          entries: names.map((name) => ({
            name,
            path: name,
            kind: 'file',
            size: 1,
            modifiedAt: '2024-01-02T00:00:00Z',
          })),
          total: names.length,
          offset: 0,
          limit: 100,
        },
      })
    }
    return route.fulfill({ status: 405 })
  })
  await page.goto('/e2e/fixture.html?theme=' + colorScheme)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const picker = page.waitForEvent('filechooser')
  await button('Upload files').click()
  await (
    await picker
  ).setFiles(
    ['ok', 'existing', 'lost', 'later', 'late'].map((name) => ({
      name: name + '.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(name),
    })),
  )
  const initial = ['ok.txt:ok', 'existing.txt:existing', 'lost.txt:lost']
  await expect.poll(() => writes).toEqual(initial)
  await context.setOffline(true)
  const modal = page.getByRole('dialog')
  await expect(modal.getByText(/Outcome unknown/)).toBeVisible()
  await context.setOffline(false)
  release.resolve()
  await expect(modal.getByText('Not sent', { exact: true })).toHaveCount(2)
  const results = modal.getByRole('listitem')
  await expect(results.filter({ hasText: 'lost.txt' })).toContainText('Outcome unknown')
  for (const name of ['later.txt', 'late.txt'])
    await expect(results.filter({ hasText: name })).toContainText('Not sent')
  await expect(modal.getByText('Name already exists')).toBeVisible()
  await expect(button('Close')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  const check = button('Check destination')
  await expect(check).toBeFocused()
  fail = true
  await page.keyboard.press('Enter')
  await expect(modal.getByText(/Could not check/)).toBeVisible()
  fail = false
  writable = false
  await check.click()
  await expect(modal.getByText(/Writing is unavailable/)).toBeVisible()
  await expect(modal.getByRole('button', { name: /Retry/ })).toHaveCount(0)
  writable = true
  await check.click()
  await expect(modal.getByText(/Matching names do not verify file contents/)).toBeVisible()
  await expect(modal.getByText(/Name present/)).toHaveCount(2)
  await expect(modal.getByRole('button', { name: /Retry/ })).toHaveCount(2)
  await expect(modal.getByRole('status')).toHaveText('1 of 5 uploaded')
  expect(writes).toEqual(initial)
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  if (process.env.UPLOAD_CAPTURE)
    await page.screenshot({ path: process.env.UPLOAD_CAPTURE + '/' + info.project.name + '.png' })
  await checkUploadReflow(modal, 'Close')
  await page.keyboard.press('Tab')
  await expect(button('Retry later.txt')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(modal.getByRole('status')).toHaveText('2 of 5 uploaded')
  await check.click()
  await expect(button('Retry late.txt')).toBeVisible()
  hold = true
  await button('Retry late.txt').click()
  await expect(modal.getByRole('button', { name: /Retry/ })).toHaveCount(0)
  await expect(modal.getByRole('region', { name: 'Upload details' })).toBeFocused()
  expect(writes).toEqual([...initial, 'later.txt:later'])
  await button('Close').click()
  await expect(button('Upload files')).toBeFocused()
})
