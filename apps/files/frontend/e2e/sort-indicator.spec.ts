import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { mockApi, openFiles } from './files-fixtures'

// Expected row order mirroring the backend comparator: directories first, then
// the selected fixed direction, with name as the final tie-break.
const NAME_ORDER = ['Projects', 'Image.svg', 'Notes.md', 'Shortcut.txt']
const SIZE_ORDER = ['Projects', 'Notes.md', 'Image.svg', 'Shortcut.txt']
const MODIFIED_ORDER = ['Projects', 'Image.svg', 'Shortcut.txt', 'Notes.md']

async function rowOrder(page: Page): Promise<(string | null)[]> {
  return page
    .locator('ul[aria-label="Files and folders"] > li button[aria-pressed]')
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))
}

// The column header is aria-hidden inside the app's shadow DOM, so resolve it
// with a locator (which pierces shadow DOM) and read the active arrow from it.
async function activeArrowDirection(page: Page, label: string): Promise<string | null> {
  const header = page
    .locator('div[aria-hidden="true"]')
    .filter({ has: page.getByText(label, { exact: true }) })
    .first()
  return header.evaluate((element, columnLabel) => {
    const column = Array.from(element.querySelectorAll('span')).find(
      (span) => span.textContent?.trim() === columnLabel,
    )
    const arrow = column?.querySelector('span')
    if (!arrow) return null
    if (arrow.className.includes('border-b-current')) return 'asc'
    if (arrow.className.includes('border-t-current')) return 'desc'
    return null
  }, label)
}

test('marks the active sort column and announces the sort direction', async ({
  page,
  colorScheme,
}) => {
  const requests = await mockApi(page)
  await openFiles(page, colorScheme ?? undefined)

  await expect(page.getByRole('list', { name: 'Files and folders' })).toBeVisible()
  await expect(page.getByText('Sorted by name, folders first, then A to Z')).toHaveCount(1)

  // Default sort is name ascending: folders first, then lexical A to Z.
  expect(await rowOrder(page)).toEqual(NAME_ORDER)
  expect(
    requests.some((request) => request.pathname.endsWith('/entries') && request.sort === 'name'),
  ).toBe(true)
  if ((page.viewportSize()?.width ?? 0) >= 640) {
    expect(await activeArrowDirection(page, 'Name')).toBe('asc')
    expect(await activeArrowDirection(page, 'Size')).toBeNull()
    expect(await activeArrowDirection(page, 'Modified')).toBeNull()
  }

  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Size', exact: true }).click()
  await expect(page.getByText('Sorted by size, folders first, then largest first')).toHaveCount(1)
  await expect(page.getByText('Sorted by name, folders first, then A to Z')).toHaveCount(0)
  // Size descending: folders first, then largest to smallest.
  expect(await rowOrder(page)).toEqual(SIZE_ORDER)
  expect(
    requests.some((request) => request.pathname.endsWith('/entries') && request.sort === 'size'),
  ).toBe(true)
  if ((page.viewportSize()?.width ?? 0) >= 640) {
    expect(await activeArrowDirection(page, 'Size')).toBe('desc')
    expect(await activeArrowDirection(page, 'Name')).toBeNull()
  }

  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Modified', exact: true }).click()
  await expect(page.getByText('Sorted by modified, folders first, then newest first')).toHaveCount(
    1,
  )
  // Modified newest-first: folders first, then newest to oldest.
  expect(await rowOrder(page)).toEqual(MODIFIED_ORDER)
  expect(
    requests.some(
      (request) => request.pathname.endsWith('/entries') && request.sort === 'modified',
    ),
  ).toBe(true)
  if ((page.viewportSize()?.width ?? 0) >= 640) {
    expect(await activeArrowDirection(page, 'Modified')).toBe('desc')
    expect(await activeArrowDirection(page, 'Size')).toBeNull()
  }

  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-6-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
})

test('explains a read-only empty folder without suggesting uploads', async ({
  page,
  colorScheme,
}) => {
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() !== 'GET') return route.fulfill({ status: 405 })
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
      return route.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } })
    return route.fulfill({ status: 404 })
  })
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  await expect(page.getByText('No files here')).toBeVisible()
  await expect(
    page.getByText('Shared storage is read-only, so files cannot be added here.'),
  ).toBeVisible()
  await expect(
    page.getByText(
      'Choose Upload files to save a document from your device in this folder, or create a folder first.',
    ),
  ).toHaveCount(0)
})

test('keeps empty storage unknown when the root fails and recovers on retry', async ({
  page,
  colorScheme,
}) => {
  let rootAvailable = false
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() !== 'GET') return route.fulfill({ status: 405 })
    if (url.pathname.endsWith('/root')) {
      if (!rootAvailable)
        return route.fulfill({
          status: 503,
          json: { error: { code: 'UNAVAILABLE', message: 'Storage is not available' } },
        })
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    }
    if (url.pathname.endsWith('/entries'))
      return route.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } })
    return route.fulfill({ status: 404 })
  })
  // Writable grant (no readonly flag): the empty listing must not be described
  // as read-only while the root is unavailable.
  await page.goto('/e2e/fixture.html?theme=' + (colorScheme === 'light' ? 'light' : 'dark'))
  await expect(page.getByText('No files here')).toBeVisible()
  await expect(
    page.getByText(
      'Storage status is not available yet, so it is unclear whether files can be added here.',
    ),
  ).toBeVisible()
  await expect(
    page.getByText('Shared storage is read-only, so files cannot be added here.'),
  ).toHaveCount(0)
  await expect(
    page.getByText(
      'Choose Upload files to save a document from your device in this folder, or create a folder first.',
    ),
  ).toHaveCount(0)

  // Recovery: the root becomes available and retry re-fetches it.
  rootAvailable = true
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(
    page.getByText(
      'Choose Upload files to save a document from your device in this folder, or create a folder first.',
    ),
  ).toBeVisible()
  await expect(
    page.getByText(
      'Storage status is not available yet, so it is unclear whether files can be added here.',
    ),
  ).toHaveCount(0)
})
