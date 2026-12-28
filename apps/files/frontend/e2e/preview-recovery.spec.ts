import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { mockApi, openFiles } from './files-fixtures'

test('retry interrupted preview, reject changed or inaccessible content and forget late reads', async ({
  page,
  colorScheme,
}, info) => {
  const text = 'Item,Count\nTea,4'
  await mockApi(page, { 'Orders.csv': text, 'Photo.png': 'bad' })
  let mode = 'error'
  let reads = 0
  let resume!: () => void
  const pending = new Promise<void>((resolve) => {
    resume = resolve
  })
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/apps/files/content?*', async (route) => {
    expect(route.request().method()).toBe('GET')
    reads++
    if (reads === 2) await pending
    if (mode === 'delayed') {
      await delayed
      return route.fulfill({ body: text })
    }
    if (mode === 'error') return route.abort('failed')
    if (mode === 'denied') return route.fulfill({ status: 403, body: 'private message' })
    if (mode === 'changed') return route.fulfill({ body: 'short' })
    return route.fallback()
  })
  await openFiles(page, colorScheme ?? undefined)
  const dialog = page.getByRole('dialog')
  const retry = dialog.getByRole('button', { name: 'Retry preview' })
  const close = dialog.getByRole('button', { name: 'Close', exact: true })
  const download = dialog.getByRole('link', { name: 'Download original' })
  const action = page.getByRole('button', { name: 'Actions for Orders.csv' })
  const open = async () => {
    await action.click()
    await page.getByRole('menuitem', { name: 'Preview text' }).press('Enter')
    await expect(close).toBeFocused()
  }
  const capture = async (state: string) => {
    if (process.env.PREVIEW_DIR)
      await page.screenshot({
        path: process.env.PREVIEW_DIR + '/' + info.project.name + '-' + state + '.png',
        animations: 'disabled',
      })
  }
  await open()
  await expect(retry).toBeVisible()
  await expect(download).toHaveCount(0)
  await page.keyboard.press('Tab')
  await expect(retry).toBeFocused()
  await expect(dialog.getByText('Orders.csv', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('alert')).toContainText('interrupted')
  expect(await dialog.evaluate((el) => el.clientHeight / window.innerHeight)).toBeLessThan(0.65)
  await capture('retry')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await expect(retry).toBeFocused()
  await expect(retry).toBeInViewport({ ratio: 1 })
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await capture('retry-200')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = ''
  })
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  expect(reads).toBe(1)
  mode = 'valid'
  await page.keyboard.press('Enter')
  await expect.poll(() => reads).toBe(2)
  await expect(dialog.getByRole('status').filter({ hasText: 'Loading preview' })).toContainText(
    'Loading preview',
  )
  await expect(close).toBeFocused()
  await expect(retry).toHaveCount(0)
  await expect(download).toHaveCount(0)
  await capture('loading')
  resume()
  await expect(dialog.getByRole('cell', { name: 'Tea' })).toBeVisible()
  await expect(close).toBeFocused()
  await capture('success')
  expect(reads).toBe(2)
  await page.keyboard.press('Escape')
  await expect(action).toBeFocused()
  mode = 'changed'
  await open()
  await expect(dialog.getByRole('alert')).toContainText('size changed')
  await expect(dialog.locator('pre,table,a')).toHaveCount(0)
  await expect(retry).toHaveCount(0)
  await page.keyboard.press('Escape')
  // Observe cancellation without substituting the browser's fetch implementation.
  await page.evaluate(() => {
    const fetch = window.fetch.bind(window)
    window.fetch = (input, init) => {
      if (String(input).includes('/files/content?')) {
        init?.signal?.addEventListener('abort', () => {
          document.body.dataset.previewAborted = 'true'
        })
      }
      return fetch(input, init)
    }
  })
  mode = 'delayed'
  await open()
  await expect.poll(() => reads).toBe(4)
  await page.keyboard.press('Escape')
  await expect(action).toBeFocused()
  await expect(page.locator('body')).toHaveAttribute('data-preview-aborted', 'true')
  mode = 'denied'
  await open()
  await expect(dialog.getByRole('alert')).toContainText('not available')
  release()
  await expect(dialog.getByText('private message')).toHaveCount(0)
  await expect(retry).toHaveCount(0)
  await expect(dialog.locator('pre,table,a')).toHaveCount(0)
  await capture('unavailable')
  await page.keyboard.press('Escape')
  mode = 'error'
  await page.getByRole('button', { name: 'Actions for Photo.png' }).click()
  await page.getByRole('menuitem', { name: 'Preview image' }).press('Enter')
  await expect(retry).toBeVisible()
  mode = 'valid'
  await retry.press('Enter')
  await expect(download).toHaveAttribute('href', '/api/apps/files/content?path=Photo.png')
  await expect(retry).toHaveCount(0)
  await expect(dialog.locator('img')).toHaveCount(0)
  expect(reads).toBe(7)
})
