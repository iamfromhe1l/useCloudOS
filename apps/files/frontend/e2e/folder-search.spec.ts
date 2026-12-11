import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const entry = (name: string, kind = 'file', parent = '') => ({
  name,
  path: parent ? parent + '/' + name : name,
  kind,
  size: 128,
  modifiedAt: '2024-01-02T00:00:00Z',
})
const reports = Array.from({ length: 101 }, (_, i) =>
  entry('Report..' + String(i).padStart(3, '0') + '.txt'),
)
const root = [
  entry('Projects', 'directory'),
  ...Array.from({ length: 100 }, (_, i) => entry('Archive-' + String(i).padStart(3, '0') + '.txt')),
  ...reports,
  entry('.Report..hidden.txt'),
]

test('searches names across pages, keeps view settings and resets on navigation', async ({
  page,
  colorScheme,
}) => {
  const calls: { path: string; query: string; hidden: boolean; offset: number }[] = []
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
    const query = url.searchParams.get('q') ?? ''
    const hidden = url.searchParams.get('hidden') === '1'
    const offset = Number(url.searchParams.get('offset'))
    calls.push({ path, query, hidden, offset })
    const candidates = path === 'Projects' ? [entry('Folder note.txt', 'file', path)] : root
    const matching = candidates.filter(
      ({ name }) =>
        (hidden || !name.startsWith('.')) && name.toLowerCase().includes(query.toLowerCase()),
    )
    return route.fulfill({
      json: {
        entries: matching.slice(offset, offset + 100),
        total: matching.length,
        offset,
        limit: 100,
      },
    })
  })
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  const entryButton = (name: string) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: 'Search this folder' })
  await expect(entryButton('Archive-000.txt')).toBeVisible()
  await expect(entryButton('Report..000.txt')).toHaveCount(0)
  await entryButton('Select items').click()
  await entryButton('Archive-000.txt').click()
  await input.fill(' REPORT.. ')
  expect(calls.filter(({ query }) => query)).toEqual([])
  await input.press('Enter')
  await expect(entryButton('Report..000.txt')).toBeVisible()
  await expect(page.getByText('101 matches', { exact: false })).toBeVisible()
  await expect(page.getByRole('region', { name: 'File selection' })).toHaveCount(0)
  await entryButton('Next').click()
  await expect(entryButton('Report..100.txt')).toBeVisible()
  expect(calls).toContainEqual({ path: '', query: 'REPORT..', hidden: false, offset: 100 })

  await entryButton('View').click()
  await page.getByRole('menuitemcheckbox', { name: 'Show hidden files' }).click()
  await expect(page.getByText('102 matches', { exact: false })).toBeVisible()
  await expect(entryButton('Previous')).toBeDisabled()
  await expect(entryButton('Report..000.txt')).toBeVisible()

  await input.fill('not present')
  await entryButton('Search').click()
  await expect(page.getByText('No matching items')).toBeVisible()
  await expect(entryButton('Report..000.txt')).toHaveCount(0)
  await entryButton('Clear search').click()
  await expect(input).toHaveValue('')
  await expect(input).toBeFocused()
  await expect(entryButton('Archive-000.txt')).toBeVisible()

  await input.fill('projects')
  await input.press('Enter')
  await expect(entryButton('Projects')).toBeVisible()
  await expect(page.getByText('1 match', { exact: false })).toBeVisible()
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-5-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  await entryButton('Projects').click()
  await expect(entryButton('Folder note.txt')).toBeVisible()
  await expect(input).toHaveValue('')
  expect(calls.at(-1)).toEqual({ path: 'Projects', query: '', hidden: true, offset: 0 })
})
