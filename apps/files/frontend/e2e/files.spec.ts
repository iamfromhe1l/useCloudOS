import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const MODIFIED = '2024-01-02T00:00:00Z'
const MARKDOWN = '# Notes\nОбновление проекта\nLiteral <b> tag stays text.\n'
const ENTRIES = [
  { name: 'Projects', path: 'Projects', kind: 'directory', size: 0, modifiedAt: MODIFIED },
  { name: 'Notes.md', path: 'Notes.md', kind: 'file', size: 64, modifiedAt: MODIFIED },
  { name: 'Image.svg', path: 'Image.svg', kind: 'file', size: 2048, modifiedAt: MODIFIED },
  { name: 'Shortcut.txt', path: 'Shortcut.txt', kind: 'symlink', size: 32, modifiedAt: MODIFIED },
]
const NESTED = {
  name: 'Project.txt',
  path: 'Projects/Project.txt',
  kind: 'file',
  size: 64,
  modifiedAt: MODIFIED,
}

async function mockApi(page: Page) {
  const requests: { method: string; pathname: string; path: string | null }[] = []
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    const method = route.request().method()
    const path = url.searchParams.get('path')
    requests.push({ method, pathname: url.pathname, path })
    if (method !== 'GET') {
      await route.fulfill({ status: 405 })
    } else if (url.pathname.endsWith('/root')) {
      await route.fulfill({
        json: {
          name: 'Shared storage',
          writable: false,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    } else if (url.pathname.endsWith('/entries')) {
      const entries = path === 'Projects' ? [NESTED] : ENTRIES
      await route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    } else if (url.pathname.endsWith('/content') && path === 'Notes.md') {
      await route.fulfill({
        body: MARKDOWN,
        headers: {
          'content-type': 'application/octet-stream',
          'content-disposition': 'attachment',
        },
      })
    } else {
      await route.fulfill({ status: 404 })
    }
  })
  return requests
}

async function openFiles(page: Page, colorScheme?: string) {
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  await expect(page.getByRole('button', { name: 'Notes.md', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New folder', exact: true })).toBeDisabled()
}

const viewMenu = (page: Page) => page.getByRole('button', { name: 'View', exact: true })
const item = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const actions = (page: Page, name: string) => item(page, 'Actions for ' + name)
const details = (page: Page) => page.getByRole('dialog', { name: 'Entry details', exact: true })

test('switches from list to grid, copies page selection and keeps the layout in a folder', async ({
  page,
  context,
  baseURL,
  colorScheme,
}) => {
  const requests = await mockApi(page)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL })
  await openFiles(page, colorScheme ?? undefined)

  const rows = page.getByRole('list', { name: 'Files and folders' }).getByRole('listitem')
  await expect(rows).toHaveCount(4)
  const listTop = (await rows.nth(1).boundingBox())!.y
  const listFirst = (await rows.first().boundingBox())!.y
  expect(listTop).toBeGreaterThan(listFirst)

  await viewMenu(page).click()
  await page.getByRole('menuitemradio', { name: 'Grid', exact: true }).click()
  await expect
    .poll(async () => (await rows.nth(1).boundingBox())!.y - (await rows.first().boundingBox())!.y)
    .toBe(0)

  const selectItems = item(page, 'Select items')
  await selectItems.click()
  await item(page, 'Notes.md').click()
  await expect(item(page, 'Notes.md')).toHaveAttribute('aria-pressed', 'true')
  await item(page, 'Copy 1 selected path to clipboard').click()
  await expect(page.getByText('Copied 1 path', { exact: false })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Notes.md')
  await item(page, 'Done and clear selection').click()
  await expect(selectItems).toBeFocused()

  await item(page, 'Projects').click()
  await expect(item(page, 'Project.txt')).toBeVisible()
  await viewMenu(page).click()
  await expect(page.getByRole('menuitemradio', { name: 'Grid', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.keyboard.press('Escape')

  expect(requests.some((r) => r.pathname.endsWith('/entries') && r.path === 'Projects')).toBe(true)
  expect(requests.every((r) => r.method === 'GET' && /\/(root|entries)$/.test(r.pathname))).toBe(
    true,
  )
})

test('opens details from both object menus without loading content', async ({
  page,
  colorScheme,
}) => {
  const requests = await mockApi(page)
  await openFiles(page, colorScheme ?? undefined)
  await item(page, 'Projects').click()
  await item(page, 'Project.txt').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Details', exact: true }).click()
  await expect(details(page).getByText('Projects/Project.txt', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(details(page)).toBeHidden()

  const opener = actions(page, 'Project.txt')
  await opener.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).click()
  await expect(details(page).getByText('Projects/Project.txt', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
  expect(requests.every((r) => r.method === 'GET' && /\/(root|entries)$/.test(r.pathname))).toBe(
    true,
  )
})

test('shows Markdown as literal text and excludes images and symbolic links', async ({
  page,
  colorScheme,
}) => {
  const requests = await mockApi(page)
  await openFiles(page, colorScheme ?? undefined)
  const menuItem = page.getByRole('menuitem', { name: 'Preview text', exact: true })
  await actions(page, 'Notes.md').click()
  await expect(page.getByRole('menuitem', { name: 'Copy file', exact: true })).toBeDisabled()
  await menuItem.click()
  const preview = page.getByRole('dialog', { name: 'Text preview', exact: true })
  await expect(preview.locator('pre')).toHaveJSProperty('textContent', MARKDOWN)
  await expect(preview.locator('b')).toHaveCount(0)
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-3-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  await page.keyboard.press('Escape')
  await expect(actions(page, 'Notes.md')).toBeFocused()

  for (const name of ['Image.svg', 'Shortcut.txt']) {
    await actions(page, name).click()
    await expect(menuItem).toHaveCount(0)
    await page.keyboard.press('Escape')
  }
  expect(requests.filter((r) => r.pathname.endsWith('/content')).map((r) => r.path)).toEqual([
    'Notes.md',
  ])
  expect(requests.every((r) => r.method === 'GET')).toBe(true)
})

test('copies a regular file after a name conflict, without navigating or replacing it', async ({
  page,
  colorScheme,
}) => {
  const copies: Array<{ source: string; name: string }> = []
  const entries = [...ENTRIES]
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    const method = route.request().method()
    if (method === 'GET' && url.pathname.endsWith('/root')) {
      await route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    } else if (method === 'GET' && url.pathname.endsWith('/entries')) {
      await route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    } else if (method === 'POST' && url.pathname.endsWith('/copy')) {
      const copy = route.request().postDataJSON() as { source: string; name: string }
      copies.push(copy)
      if (entries.some((entry) => entry.name === copy.name)) {
        await route.fulfill({
          status: 409,
          json: {
            error: { code: 'ALREADY_EXISTS', message: 'An entry with this name already exists' },
          },
        })
      } else {
        entries.push({
          name: copy.name,
          path: copy.name,
          kind: 'file',
          size: 64,
          modifiedAt: MODIFIED,
        })
        await route.fulfill({ status: 204 })
      }
    } else {
      await route.fulfill({ status: 405 })
    }
  })
  await page.goto('/e2e/fixture.html?theme=' + (colorScheme === 'light' ? 'light' : 'dark'))
  for (const name of ['Projects', 'Shortcut.txt']) {
    await actions(page, name).click()
    await expect(page.getByRole('menuitem', { name: 'Copy file', exact: true })).toHaveCount(0)
    await page.keyboard.press('Escape')
  }
  await actions(page, 'Notes.md').focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Copy file', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Copy file', exact: true })
  const nameInput = dialog.getByRole('textbox', { name: 'Copy name', exact: true })
  const submit = dialog.getByRole('button', { name: 'Create copy', exact: true })
  await expect(submit).toBeDisabled()
  await nameInput.fill('Notes.md')
  await submit.click()
  await expect(
    dialog.getByText('An entry with this name already exists', { exact: true }),
  ).toBeVisible()
  await nameInput.fill('Notes copy.md')
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await expect(submit).toBeEnabled()
  // Measure the settled control colors, not the disabled-to-enabled transition.
  await submit.evaluate(async (button) => {
    await Promise.allSettled(button.getAnimations().map((animation) => animation.finished))
  })
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-3-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  await submit.click()
  await expect(dialog).toBeHidden()
  await expect(item(page, 'Notes.md')).toBeVisible()
  await expect(item(page, 'Notes copy.md')).toBeVisible()
  await expect(actions(page, 'Notes.md')).toBeFocused()
  expect(copies).toEqual([
    { source: 'Notes.md', name: 'Notes.md' },
    { source: 'Notes.md', name: 'Notes copy.md' },
  ])
})
