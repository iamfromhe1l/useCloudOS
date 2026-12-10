import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const longFolder = 'Family holiday plans and photographs for the summer reunion'
const entry = (name: string, kind: 'directory' | 'file', parent = '') => ({
  name,
  kind,
  path: parent ? parent + '/' + name : name,
  size: 128,
  modifiedAt: '2026-10-14T12:00:00Z',
})
const folders = new Map([
  ['', [entry('Family', 'directory')]],
  ['Family', [entry(longFolder, 'directory', 'Family')]],
  [
    'Family/' + longFolder,
    [
      entry('Empty album', 'directory', 'Family/' + longFolder),
      entry('Plans.txt', 'file', 'Family/' + longFolder),
    ],
  ],
  ['Family/' + longFolder + '/Empty album', []],
])

test('ordinary nested browsing and search recovery', async ({
  page,
  baseURL,
  colorScheme,
}, info) => {
  const unexpected: string[] = []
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
          writable: false,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    if (url.pathname === '/api/apps/files/entries') {
      const path = url.searchParams.get('path') ?? ''
      const query = url.searchParams.get('q') ?? ''
      const entries = folders.get(path)
      if (entries) {
        const matching = entries.filter(({ name }) =>
          name.toLowerCase().includes(query.toLowerCase()),
        )
        return route.fulfill({
          json: { entries: matching, total: matching.length, offset: 0, limit: 100 },
        })
      }
    }
    if (url.pathname.startsWith('/api/')) {
      unexpected.push(url.pathname)
      return route.abort()
    }
    return route.continue()
  })
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  const list = page.getByRole('list', { name: 'Files and folders' })
  const input = page.getByRole('textbox', { name: 'Search this folder' })
  const breadcrumb = page.getByRole('navigation', { name: 'Storage path' })
  const capture = async (state: string) => {
    expect(
      (
        await new AxeBuilder({ page })
          .include('usecloud-files-v0-4-0')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([])
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
    expect(unexpected).toEqual([])
  }
  await list.getByRole('button', { name: 'Family', exact: true }).click()
  const folder = list.getByRole('button', { name: longFolder, exact: true })
  await folder.focus()
  await page.keyboard.press('Enter')
  await expect(list.getByRole('button', { name: 'Plans.txt', exact: true })).toBeVisible()
  await expect(breadcrumb.getByRole('button', { name: longFolder })).toHaveAttribute(
    'aria-current',
    'location',
  )
  const current = breadcrumb.getByRole('button', { name: longFolder, exact: true })
  await expect(current).toBeFocused()
  expect(
    await current.evaluate(
      (element) =>
        element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight,
    ),
  ).toBe(true)
  const locationBounds = await current.boundingBox()
  const railBounds = await breadcrumb.boundingBox()
  expect(locationBounds!.x).toBeGreaterThanOrEqual(railBounds!.x - 1)
  expect(locationBounds!.x + locationBounds!.width).toBeLessThanOrEqual(
    railBounds!.x + railBounds!.width + 1,
  )
  await capture('long-location')
  const initialScroll = await breadcrumb.evaluate((element) => element.scrollLeft)
  if ((await page.viewportSize())!.width < 600) expect(initialScroll).toBeGreaterThan(0)
  const family = breadcrumb.getByRole('button', { name: 'Family', exact: true })
  const root = breadcrumb.getByRole('button', { name: 'Shared storage' })
  await page.keyboard.press('Shift+Tab')
  await expect(family).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(root).toBeFocused()
  if (initialScroll > 0) {
    // Keyboard-scroll the overflow rail after reaching its ancestor.
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft')
  }
  await expect
    .poll(async () => {
      const bounds = await root.boundingBox()
      return (
        !!bounds &&
        bounds.x >= railBounds!.x - 1 &&
        bounds.x + bounds.width <= railBounds!.x + railBounds!.width + 1
      )
    })
    .toBe(true)
  if (initialScroll > 0) {
    expect(await breadcrumb.evaluate((element) => element.scrollLeft)).toBeLessThan(initialScroll)
  }
  await page.keyboard.press('Tab')
  await expect(family).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(current).toBeFocused()
  if (initialScroll > 0) {
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight')
    await expect
      .poll(() => breadcrumb.evaluate((element) => element.scrollLeft))
      .toBe(initialScroll)
  }
  await input.fill('Garden invitation')
  await input.press('Enter')
  await expect(page.getByText('No matching items')).toBeVisible()
  await expect(page.getByText('Searched for “Garden invitation”')).toBeVisible()
  await expect(page.getByText(/Subfolders are not searched/)).toBeVisible()
  await input.fill('Unsubmitted draft')
  await expect(page.getByText('Searched for “Garden invitation”')).toBeVisible()
  await capture('no-match')
  const showAll = page.getByRole('button', { name: 'Show all items' })
  await showAll.focus()
  await page.keyboard.press('Enter')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')
  await expect(list.getByRole('button', { name: 'Plans.txt', exact: true })).toBeVisible()
  await list.getByRole('button', { name: 'Empty album', exact: true }).click()
  await expect(page.getByText('No files here')).toBeVisible()
  await expect(breadcrumb.getByRole('button', { name: 'Empty album' })).toBeFocused()
  await capture('empty')
  await page.getByRole('button', { name: 'Up one folder' }).click()
  await expect(list.getByRole('button', { name: 'Plans.txt', exact: true })).toBeVisible()
  await expect(input).toHaveValue('')
  const view = page.getByRole('button', { name: 'View', exact: true })
  await view.click()
  await page.getByRole('menuitemradio', { name: 'Grid', exact: true }).click()
  await expect(view).toBeFocused()
  const gridFolder = list.getByRole('button', { name: 'Empty album', exact: true })
  await page.keyboard.press('Tab')
  await expect(gridFolder).toBeFocused()
  await capture('grid')
  await page.keyboard.press('Enter')
  await expect(page.getByText('No files here')).toBeVisible()
  await expect(breadcrumb.getByRole('button', { name: 'Empty album' })).toBeFocused()
  expect(unexpected).toEqual([])
})
