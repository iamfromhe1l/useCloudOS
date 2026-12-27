import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('first document in a folder, uncertain upload and deliberate retry', async ({
  page,
  baseURL,
  colorScheme,
}, info) => {
  const entry = (name: string, kind: 'directory' | 'file', path: string) => ({
    name,
    kind,
    path,
    size: kind === 'file' ? 4 : 0,
    modifiedAt: '2026-11-02T09:00:00Z',
  })
  const entries = [entry('Documents', 'directory', 'Documents')]
  const listed = Promise.withResolvers<void>()
  const transfer = Promise.withResolvers<void>()
  const saved: ReturnType<typeof entry>[] = []
  const requests: string[] = []
  const unexpected: string[] = []
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const path = url.searchParams.get('path') ?? ''
    if (url.origin !== baseURL) {
      unexpected.push(method + ' ' + url.pathname)
      return route.abort()
    }
    if (method === 'GET' && url.pathname === '/api/apps/files/root')
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    if (
      method === 'GET' &&
      url.pathname === '/api/apps/files/entries' &&
      ['', 'Documents'].includes(path)
    ) {
      if (path === 'Documents') await listed.promise
      const items = path === 'Documents' ? saved : entries
      return route.fulfill({ json: { entries: items, total: items.length, offset: 0, limit: 100 } })
    }
    if (
      method === 'PUT' &&
      url.pathname === '/api/apps/files/content' &&
      path === 'Documents/Notes.txt'
    ) {
      requests.push(path)
      if (requests.length === 1) {
        await transfer.promise
        return route.fulfill({
          status: 503,
          json: { error: { message: 'Synthetic upload unavailable' } },
        })
      }
      saved.push(entry('Notes.txt', 'file', path))
      return route.fulfill({ status: 204 })
    }
    if (method !== 'GET' || url.pathname.startsWith('/api/')) {
      unexpected.push(method + ' ' + url.pathname)
      return route.abort()
    }
    return route.continue()
  })
  const capture = async (state: string) => {
    await page.evaluate(async () => {
      await document.fonts.ready
      // Wait for the enabled/disabled tonal transition to settle before contrast checks.
      const root = document.querySelector('usecloud-files-v0-7-0')?.shadowRoot
      const animations =
        root
          ?.getAnimations()
          .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime)) ??
        []
      await Promise.allSettled(animations.map((animation) => animation.finished))
    })
    expect(
      (
        await new AxeBuilder({ page })
          .include('usecloud-files-v0-7-0')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([])
    await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
    expect(unexpected).toEqual([])
  }
  await page.goto('/e2e/fixture.html?theme=' + colorScheme)
  await page.getByRole('button', { name: 'Documents', exact: true }).click()
  const upload = page.getByRole('button', { name: 'Upload files', exact: true })
  try {
    await expect(page.getByText('Reading this folder…')).toBeVisible()
    await expect(upload).toBeDisabled()
    await capture('loading')
  } finally {
    listed.resolve()
  }
  await expect(
    page.getByText(
      'Choose Upload files to save a document from your device in this folder, or create a folder first.',
    ),
  ).toBeVisible()
  await expect(upload).toBeEnabled()
  await capture('empty')
  const pick = async () => {
    const chooser = page.waitForEvent('filechooser')
    await upload.click()
    await (
      await chooser
    ).setFiles({ name: 'Notes.txt', mimeType: 'text/plain', buffer: Buffer.from('note') })
  }
  await pick()
  const dialog = page.getByRole('dialog', { name: 'Upload files' })
  try {
    await expect(dialog.getByText('Destination: Shared storage / Documents')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Cancel upload' })).toBeEnabled()
    await capture('uploading')
  } finally {
    transfer.resolve()
  }
  await expect(dialog.getByText(/Upload outcome could not be confirmed/)).toBeVisible()
  await expect(dialog.getByText('Outcome unknown', { exact: true })).toBeVisible()
  await expect(dialog.getByText(/Closing clears this selection/)).toBeVisible()
  expect(requests).toHaveLength(1)
  await capture('error')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(upload).toBeFocused()
  await expect(page.getByText(/Choose Upload files to save a document/)).toBeVisible()
  await pick()
  await expect(dialog.getByText('Upload complete. Close to return to the folder.')).toBeVisible()
  await expect(dialog.getByRole('status')).toHaveText('1 of 1 uploaded')
  await capture('success')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Notes.txt', exact: true })).toBeVisible()
  await expect(upload).toBeFocused()
  await capture('saved')
  expect(requests).toEqual(['Documents/Notes.txt', 'Documents/Notes.txt'])
})
