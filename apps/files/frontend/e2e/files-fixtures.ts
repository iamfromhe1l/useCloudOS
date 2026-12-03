import { expect, type Page } from '@playwright/test'

export const MODIFIED = '2024-01-02T00:00:00Z'
export const MARKDOWN = '# Notes\nОбновление проекта\nLiteral <b> tag stays text.\n'
export const ENTRIES = [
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

export async function mockApi(
  page: Page,
  contents: Record<string, string> = { 'Notes.md': MARKDOWN },
) {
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
      const extra = Object.entries(contents)
        .filter(([name]) => name !== 'Notes.md')
        .map(([name, body]) => ({
          name,
          path: name,
          kind: 'file',
          size: Buffer.byteLength(body),
          modifiedAt: MODIFIED,
        }))
      const entries = path === 'Projects' ? [NESTED] : [...ENTRIES, ...extra]
      await route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    } else if (url.pathname.endsWith('/content') && path && Object.hasOwn(contents, path)) {
      await route.fulfill({
        body: contents[path],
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

export async function openFiles(page: Page, colorScheme?: string) {
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  await expect(page.getByRole('button', { name: 'Notes.md', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New folder', exact: true })).toBeDisabled()
}
