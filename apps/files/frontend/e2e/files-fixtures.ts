import { expect, type Page } from '@playwright/test'

export const MODIFIED = '2024-01-02T00:00:00Z'
const note = '# Notes\nОбновление проекта\nLiteral <b> tag stays text.\n'

// Keep the 4 KiB sorting fixture consistent with the content gateway.
export const MARKDOWN = note + ' '.repeat(4096 - Buffer.byteLength(note))

export interface FixtureEntry {
  name: string
  path: string
  kind: 'file' | 'directory' | 'symlink'
  size: number
  modifiedAt: string
}

// Synthetic entries with distinct sizes and timestamps so the backend ordering
// (directories first, then the selected fixed direction) is observable in tests.
export const ENTRIES: FixtureEntry[] = [
  { name: 'Projects', path: 'Projects', kind: 'directory', size: 0, modifiedAt: MODIFIED },
  {
    name: 'Image.svg',
    path: 'Image.svg',
    kind: 'file',
    size: 2048,
    modifiedAt: '2024-06-15T00:00:00Z',
  },
  {
    name: 'Notes.md',
    path: 'Notes.md',
    kind: 'file',
    size: 4096,
    modifiedAt: '2023-12-01T00:00:00Z',
  },
  {
    name: 'Shortcut.txt',
    path: 'Shortcut.txt',
    kind: 'symlink',
    size: 64,
    modifiedAt: '2024-03-20T00:00:00Z',
  },
]

const NESTED: FixtureEntry = {
  name: 'Project.txt',
  path: 'Projects/Project.txt',
  kind: 'file',
  size: 64,
  modifiedAt: MODIFIED,
}

function fileTypeExtension(name: string) {
  const trimmed = name.startsWith('.') ? name.slice(1) : name
  const dot = trimmed.lastIndexOf('.')
  return dot > 0 ? trimmed.slice(dot + 1).toLowerCase() : ''
}

// Mirrors the Files backend comparator: directories first, then the selected
// fixed direction (name ascending, size descending, modified newest-first,
// type kind/extension ascending), with name as the final tie-break.
export function sortEntries(entries: FixtureEntry[], order: string) {
  return [...entries].sort((a, b) => {
    const aDir = a.kind === 'directory'
    const bDir = b.kind === 'directory'
    if (aDir !== bDir) return aDir ? -1 : 1
    if (order === 'size' && a.size !== b.size) return a.size > b.size ? -1 : 1
    if (order === 'modified' && a.modifiedAt !== b.modifiedAt)
      return a.modifiedAt > b.modifiedAt ? -1 : 1
    if (order === 'type') {
      if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1
      if (a.kind === 'file') {
        const aExt = fileTypeExtension(a.name)
        const bExt = fileTypeExtension(b.name)
        if (aExt !== bExt) return aExt !== '' && (bExt === '' || aExt < bExt) ? -1 : 1
      }
    }
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  })
}

export async function mockApi(
  page: Page,
  contents: Record<string, string> = { 'Notes.md': MARKDOWN },
  empty = false,
) {
  const requests: {
    method: string
    pathname: string
    path: string | null
    sort: string | null
  }[] = []
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    const method = route.request().method()
    const path = url.searchParams.get('path')
    const sort = url.searchParams.get('sort')
    requests.push({ method, pathname: url.pathname, path, sort })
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
      if (empty) return route.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } })
      const extra: FixtureEntry[] = Object.entries(contents)
        .filter(([name]) => name !== 'Notes.md')
        .map(([name, body]) => ({
          name,
          path: name,
          kind: 'file',
          size: Buffer.byteLength(body),
          modifiedAt: MODIFIED,
        }))
      const entries =
        path === 'Projects' ? [NESTED] : sortEntries([...ENTRIES, ...extra], sort ?? 'name')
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
