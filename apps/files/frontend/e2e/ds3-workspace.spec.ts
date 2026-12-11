import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { type FixtureEntry, MODIFIED } from './files-fixtures'

const longName = 'House insurance and household documents for the upcoming annual renewal.pdf'
const entries: FixtureEntry[] = [
  { name: 'Family', path: 'Family', kind: 'directory', size: 0, modifiedAt: MODIFIED },
  { name: 'Home & bills', path: 'Home & bills', kind: 'directory', size: 0, modifiedAt: MODIFIED },
  { name: 'Photos', path: 'Photos', kind: 'directory', size: 0, modifiedAt: MODIFIED },
  { name: longName, path: longName, kind: 'file', size: 2_400_000, modifiedAt: MODIFIED },
  {
    name: 'Kitchen photo.jpg',
    path: 'Kitchen photo.jpg',
    kind: 'file',
    size: 3_800_000,
    modifiedAt: MODIFIED,
  },
  {
    name: 'School calendar.csv',
    path: 'School calendar.csv',
    kind: 'file',
    size: 14_200,
    modifiedAt: '2026-12-09T09:12:00Z',
  },
  {
    name: 'Warranty notes.txt',
    path: 'Warranty notes.txt',
    kind: 'file',
    size: 3200,
    modifiedAt: '2026-12-07T08:30:00Z',
  },
  {
    name: 'Weekend plans.txt',
    path: 'Weekend plans.txt',
    kind: 'file',
    size: 4096,
    modifiedAt: MODIFIED,
  },
]

test('Files workspace keeps navigation, complete names and details reachable', async ({
  page,
  baseURL,
  colorScheme,
}, info) => {
  const unexpected: string[] = []
  let response: 'loaded' | 'unavailable' | 'empty' = 'loaded'
  await page.route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== baseURL || request.method() !== 'GET') {
      unexpected.push(request.method() + ' ' + url.pathname)
      return route.abort()
    }
    if (url.pathname === '/api/apps/files/root')
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          availableBytes: 30 * 1024 ** 3,
          totalBytes: 64 * 1024 ** 3,
          maxUploadBytes: 10 * 1024 ** 2,
        },
      })
    if (url.pathname === '/api/apps/files/entries') {
      const path = url.searchParams.get('path') ?? ''
      if (response === 'unavailable')
        return route.fulfill({ status: 503, json: { message: 'Unavailable' } })
      const visible = path || response === 'empty' ? [] : entries
      return route.fulfill({
        json: { entries: visible, total: visible.length, offset: 0, limit: 100 },
      })
    }
    if (url.pathname.startsWith('/api/')) {
      unexpected.push(url.pathname)
      return route.abort()
    }
    return route.continue()
  })
  await page.goto(
    '/e2e/fixture.html?seed=moss&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  const list = page.getByRole('list', { name: 'Files and folders' })
  const name = list.getByRole('button', { name: longName, exact: true })
  await expect(name).toBeVisible()
  const rail = page.getByRole('complementary', { name: 'Storage locations' })
  if (info.project.name.startsWith('desktop')) await expect(rail).toBeVisible()
  else await expect(rail).toHaveCount(0)
  const capture = async (state: string) => {
    await page.evaluate(() => document.fonts.ready)
    const { violations } = await new AxeBuilder({ page })
      .include('usecloud-files-v0-4-0')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(violations).toEqual([])
    await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
  }
  await name.focus()
  await page.keyboard.press('Enter')
  await expect(name).toHaveAttribute('aria-pressed', 'true')
  await capture('loaded-selection')
  const opener = list.getByRole('button', { name: 'Actions for ' + longName })
  await opener.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).click()
  const desktop = info.project.name.startsWith('desktop')
  const dialog = desktop
    ? page.getByRole('complementary', { name: 'Entry details' })
    : page.getByRole('dialog', { name: 'Entry details' })
  await expect(dialog.getByText(longName, { exact: true }).first()).toBeVisible()
  const close = dialog.getByRole('button', { name: 'Close' })
  await expect(close).toBeFocused()
  await expect(close).toBeInViewport({ ratio: 1 })
  await capture('details')
  if (desktop) {
    await expect(page.getByRole('dialog', { name: 'Entry details' })).toHaveCount(0)
    const panelBox = await dialog.boundingBox()
    const listBox = await list.boundingBox()
    expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(panelBox!.x)
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByRole('region', { name: 'File metadata' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(list.getByRole('button', { name: 'Actions for Weekend plans.txt' })).toBeFocused()
    const other = list.getByRole('button', { name: 'Weekend plans.txt', exact: true })
    await other.click()
    await expect(dialog.getByText('Weekend plans.txt', { exact: true }).first()).toBeVisible()
    await expect(other).toBeFocused()
    // Explicit Close returns to the last selected file, without a focus trap.
    await close.click()
    await expect(other).toBeFocused()
    await expect(dialog).toBeHidden()
    await opener.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Details', exact: true }).click()
    await expect(close).toBeFocused()
    // Responsive presentation changes preserve the object and focus.
    await page.setViewportSize({ width: 390, height: 844 })
    const narrow = page.getByRole('dialog', { name: 'Entry details' })
    await expect(narrow.getByRole('button', { name: 'Close' })).toBeFocused()
    await expect(narrow.getByText(longName, { exact: true }).first()).toBeVisible()
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(close).toBeFocused()
    await expect(narrow).toHaveCount(0)
  }
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
  if (info.project.name.startsWith('desktop')) {
    await list.getByRole('button', { name: 'Family', exact: true }).click()
    await expect(page.getByText('No files here')).toBeVisible()
    await rail.getByRole('button', { name: 'Open Shared storage root' }).click()
    await expect(name).toBeVisible()
  }
  if (info.project.name.startsWith('compact')) {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await expect(page.getByRole('textbox', { name: 'Search this folder' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Upload files' })).toBeVisible()
    await opener.scrollIntoViewIfNeeded()
    await expect(opener).toBeInViewport({ ratio: 1 })
    await opener.focus()
    await page.keyboard.press('Enter')
    const menuDetails = page.getByRole('menuitem', { name: 'Details', exact: true })
    await menuDetails.scrollIntoViewIfNeeded()
    await expect(menuDetails).toBeInViewport({ ratio: 0.99 })
    await menuDetails.focus()
    await page.keyboard.press('Enter')
    await expect(close).toBeFocused()
    await expect(close).toBeInViewport({ ratio: 1 })
    await expect(dialog.locator('.files-detail-icon')).toBeHidden()
    await capture('details-at-200-percent')
    await page.keyboard.press('Escape')
    await expect(opener).toBeFocused()
  }
  // The fixture changes only its read response. Revalidation of the same
  // context retains honest cached details, then confirmed absence closes it.
  await opener.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(close).toBeFocused()
  response = 'unavailable'
  await page.waitForTimeout(5100)
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(
    dialog.getByText('Last known details; current metadata is not confirmed.'),
  ).toBeVisible()
  if (desktop) {
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByRole('region', { name: 'File metadata' })).toBeFocused()
  }
  response = 'empty'
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Shared storage', exact: true })).toBeFocused()
  await expect(page.getByText('No files here')).toBeVisible()
  expect(unexpected).toEqual([])
})
