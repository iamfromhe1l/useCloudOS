import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, test } from '@playwright/test'

test('long destination remains readable and unconfirmed upload may already be saved', async ({
  page,
  baseURL,
  colorScheme,
}, info) => {
  const folders = Array.from(
    { length: 5 },
    (_, index) =>
      'Family document collection ' +
      (index + 1) +
      ' — ' +
      'School records, household notes, travel plans and important correspondence '
        .repeat(2)
        .trim(),
  )
  const path = folders.join('/')
  const entry = (name: string, location: string, kind: 'directory' | 'file') => ({
    name,
    path: location,
    kind,
    size: kind === 'file' ? 4 : 0,
    modifiedAt: '2026-11-02T09:00:00Z',
  })
  const received: string[] = []
  const unexpected: string[] = []
  const transfer = Promise.withResolvers<void>()
  let saved = false
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const current = url.searchParams.get('path') ?? ''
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
    if (method === 'GET' && url.pathname === '/api/apps/files/entries') {
      const index =
        current === ''
          ? 0
          : folders.findIndex((_, i) => folders.slice(0, i + 1).join('/') === current) + 1
      if (current === '' || index > 0) {
        const items =
          index < folders.length
            ? [entry(folders[index], folders.slice(0, index + 1).join('/'), 'directory')]
            : saved
              ? [entry('Notes.txt', path + '/Notes.txt', 'file')]
              : []
        return route.fulfill({
          json: { entries: items, total: items.length, offset: 0, limit: 100 },
        })
      }
    }
    if (
      method === 'PUT' &&
      url.pathname === '/api/apps/files/content' &&
      current === path + '/Notes.txt'
    ) {
      received.push(current)
      await transfer.promise
      saved = true
      return route.fulfill({
        status: 503,
        json: { error: { message: 'Synthetic response unavailable' } },
      })
    }
    if (method !== 'GET' || url.pathname.startsWith('/api/')) {
      unexpected.push(method + ' ' + url.pathname)
      return route.abort()
    }
    return route.continue()
  })
  await page.goto('/e2e/fixture.html?theme=' + colorScheme)
  const list = page.getByRole('list', { name: 'Files and folders' })
  for (const folder of folders)
    await list.getByRole('button', { name: folder, exact: true }).click()
  await expect(page.getByText(/Choose Upload files to save a document/)).toBeVisible()

  const compact = (page.viewportSize()?.width ?? 0) < 600
  const upload = page.getByRole('button', { name: 'Upload files', exact: true })
  const chooser = page.waitForEvent('filechooser')
  await upload.click()
  await (
    await chooser
  ).setFiles({ name: 'Notes.txt', mimeType: 'text/plain', buffer: Buffer.from('note') })
  const dialog = page.getByRole('dialog', { name: 'Upload files' })
  await expect(dialog).toBeVisible()
  if (compact)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
  const region = dialog.getByRole('region', { name: 'Upload details' })
  const actionVisible = async (button: Locator) => {
    await expect(button).toBeInViewport({ ratio: 1 })
    const [bounds, modal] = await Promise.all([button.boundingBox(), dialog.boundingBox()])
    expect(bounds).not.toBeNull()
    expect(modal).not.toBeNull()
    expect(bounds!.y).toBeGreaterThanOrEqual(modal!.y)
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(modal!.y + modal!.height)
  }
  const capture = async (state: string) => {
    await page.evaluate(async () => {
      await document.fonts.ready
      const root = document.querySelector('usecloud-files-v0-7-0')?.shadowRoot
      await Promise.allSettled(
        (root?.getAnimations() ?? [])
          .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
          .map((a) => a.finished),
      )
    })
    // The enlarged-text case audits the dialog, not the unrelated background Files layout.
    // The ordinary first-document suite retains its whole-app axe checks.
    const axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    const result = await (
      compact
        ? axe.include([['usecloud-files-v0-7-0', '[role="dialog"]']])
        : axe.include('usecloud-files-v0-7-0')
    ).analyze()
    expect(result.violations).toEqual([])
    if (compact)
      expect(result.passes.some((rule) => rule.id === 'scrollable-region-focusable')).toBe(true)
    await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
  }
  const cancel = dialog.getByRole('button', { name: 'Cancel upload' })
  try {
    await expect(
      region.getByText('Destination: Shared storage / ' + path, { exact: true }),
    ).toBeAttached()
    await expect.poll(() => received.length).toBe(1)
    await actionVisible(cancel)
    await region.focus()
    await page.keyboard.press('Tab')
    await expect(cancel).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(region).toBeFocused()
    if (compact) {
      expect(await region.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
      await page.keyboard.press('End')
      await expect.poll(() => region.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
      await actionVisible(cancel)
      await page.keyboard.press('Home')
      await expect.poll(() => region.evaluate((el) => el.scrollTop)).toBe(0)
    }
    await capture('long-uploading')
  } finally {
    transfer.resolve()
  }
  await expect(dialog.getByText(/Upload outcome could not be confirmed/)).toBeAttached()
  await expect(dialog.getByText(/Close and check the folder/)).toBeAttached()
  await expect(dialog.getByText(/Upload complete/)).toHaveCount(0)
  const close = dialog.getByRole('button', { name: 'Close' })
  await actionVisible(close)
  await region.focus()
  await page.keyboard.press('End')
  if (compact) await expect.poll(() => region.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await actionVisible(close)
  await capture('long-unconfirmed')
  await page.keyboard.press('Tab')
  const check = dialog.getByRole('button', { name: 'Check destination', exact: true })
  await expect(check).toBeFocused()
  await actionVisible(check)
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(upload).toBeFocused()
  if (compact)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = ''
    })
  await expect(list.getByRole('button', { name: 'Notes.txt', exact: true })).toBeVisible()
  expect(received).toEqual([path + '/Notes.txt'])
  expect(unexpected).toEqual([])
})
