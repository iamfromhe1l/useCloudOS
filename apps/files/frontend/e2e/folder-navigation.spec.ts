import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const entry = (path: string, kind: 'directory' | 'file') => ({
  path,
  name: path.split('/').at(-1),
  kind,
  size: 0,
  modifiedAt: '2024-01-02T00:00:00Z',
})
const fixtures = new Map([
  ['', [entry('Projects', 'directory'), entry('Media', 'directory'), entry('Home.txt', 'file')]],
  [
    'Projects',
    [entry('Projects/Reports..2026', 'directory'), entry('Projects/Summary.txt', 'file')],
  ],
  ['Projects/Reports..2026', [entry('Projects/Reports..2026/Report.txt', 'file')]],
  ['Media', [entry('Media/Audio.txt', 'file')]],
])

test('navigates through folder history and opens validated relative paths', async ({
  page,
  colorScheme,
}) => {
  const calls: { path: string; limit: number; query: string }[] = []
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
    if (!url.pathname.endsWith('/entries')) return route.fulfill({ status: 404 })
    const path = url.searchParams.get('path') ?? ''
    const limit = Number(url.searchParams.get('limit'))
    const query = url.searchParams.get('q') ?? ''
    calls.push({ path, limit, query })
    const entries = fixtures.get(path)
    if (!entries) return route.fulfill({ status: 404 })
    const filtered = entries.filter(({ name }) => name?.toLowerCase().includes(query.toLowerCase()))
    return route.fulfill({
      json: { entries: filtered.slice(0, limit), total: filtered.length, offset: 0, limit },
    })
  })
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const content = page.getByRole('list', { name: 'Files and folders' })
  const breadcrumb = page.getByRole('navigation', { name: 'Storage path' })
  const dialog = page.getByRole('dialog', { name: 'Go to folder' })
  const field = dialog.getByRole('textbox', { name: 'Folder path' })

  await expect(button('Back')).toBeDisabled()
  await expect(button('Up one folder')).toBeDisabled()
  await expect(content.getByRole('button', { name: 'Projects', exact: true })).toBeVisible()
  await content.getByRole('button', { name: 'Projects', exact: true }).click()
  await expect(button('Summary.txt')).toBeVisible()
  await content.getByRole('button', { name: 'Reports..2026', exact: true }).click()
  await expect(button('Report.txt')).toBeVisible()
  await expect(breadcrumb.getByRole('button', { name: 'Reports..2026' })).toHaveAttribute(
    'aria-current',
    'location',
  )
  await button('Back').click()
  await expect(button('Summary.txt')).toBeVisible()
  await button('Forward').click()
  await expect(button('Report.txt')).toBeVisible()
  await button('Up one folder').click()
  await expect(button('Summary.txt')).toBeVisible()
  await button('Back').click()
  await expect(button('Report.txt')).toBeVisible()

  await button('Go to folder').click()
  await expect(field).toBeFocused()
  await field.fill('../Outside')
  await field.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('relative to Shared storage')
  expect(calls.some(({ path }) => path === '../Outside')).toBe(false)
  await field.fill('Missing')
  await field.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('not accessible')
  await expect(breadcrumb.getByRole('button', { name: 'Reports..2026' })).toHaveAttribute(
    'aria-current',
    'location',
  )
  await field.fill('Media')
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-3-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  await field.press('Enter')
  await expect(button('Audio.txt')).toBeVisible()
  await expect(dialog).toBeHidden()
  await expect(button('Go to folder')).toBeFocused()
  await expect(button('Forward')).toBeDisabled()
  expect(calls).toContainEqual({ path: 'Media', limit: 1, query: '' })
  expect(calls).toContainEqual({ path: 'Media', limit: 100, query: '' })

  await button('Go to folder').click()
  await field.fill('Projects/Reports..2026')
  await field.press('Enter')
  await expect(button('Report.txt')).toBeVisible()
  expect(calls).toContainEqual({ path: 'Projects/Reports..2026', limit: 1, query: '' })
  await button('Go to folder').click()
  await field.fill('Media')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(button('Report.txt')).toBeVisible()
})
