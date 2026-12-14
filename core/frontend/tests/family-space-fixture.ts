import { expect, type Locator, type Page } from '@playwright/test'

import { filesFixture } from './files-fixture'

type Actor = 'admin' | 'sam' | 'river' | 'replacement'
type Access = 'view' | 'edit'
interface Entry {
  name: string
  path: string
  kind: 'file' | 'directory'
  size: number
  modifiedAt: string
}
const folder = (id: string, name: string, owned: boolean, edit: boolean) => ({
  id,
  name,
  owned,
  capabilities: { view: true, edit, share: owned, delete: false },
})
const entry = (path: string, kind: Entry['kind']): Entry => ({
  path,
  name: path.split('/').at(-1)!,
  kind,
  size: 16,
  modifiedAt: '2026-10-14T20:43:00Z',
})
const familyPath = '/api/apps/files/family/'
const corePath = '/api/v1/family/members'
/** Fictional response snapshots for ordinary UI interactions only. This is not
 * an implementation of authority or a substitute for the native backend tests. */
export function createFamilyHousehold(pilot = false) {
  return {
    pilot,
    enrolled: false,
    incoming: true,
    unavailable: false,
    holdUpload: undefined as Promise<void> | undefined,
    folders: new Map<string, ReturnType<typeof folder>>(),
    entries: new Map<string, Entry[]>(),
    content: new Map<string, Buffer>(),
    share: undefined as
      { folder: string; member: string; access: Access; active: boolean } | undefined,
  }
}

export async function familySpaceFixture(
  page: Page,
  baseURL: string | undefined,
  theme: string,
  household = createFamilyHousehold(),
  actor: Actor = 'admin',
) {
  const unexpected: string[] = []
  const calls: string[] = []
  const state = {
    actor,
    get unavailable() {
      return household.unavailable
    },
    set unavailable(value: boolean) {
      household.unavailable = value
    },
    get holdUpload() {
      return household.holdUpload
    },
    set holdUpload(value: Promise<void> | undefined) {
      household.holdUpload = value
    },
  }
  // Existing single-page callers retain their mutable controls. Independent
  // page fixtures use a fixed actor and share only fictional server state.
  const familyOffered = () =>
    state.actor === 'river' ||
    state.actor === 'replacement' ||
    (state.actor === 'sam' && household.enrolled)
  await page.route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === baseURL && request.method() === 'GET' && !url.pathname.startsWith('/api/'))
      return route.continue()
    unexpected.push(request.method() + ' ' + url.pathname)
    return route.abort()
  })
  await filesFixture(page, theme, familyOffered, () => [
    'storage.shared.read',
    ...(familyOffered() ? ['files.family'] : []),
  ])
  await page.route('**/api/v1/session', (route) =>
    route.fulfill({
      json: {
        id: 'core-account-' + state.actor,
        username: 'fixture-' + state.actor,
        role: state.actor === 'admin' ? 'admin' : 'user',
      },
    }),
  )
  await page.route('**/api/v1/sessions', (route) => route.fulfill({ json: { sessions: [] } }))
  await page.route('**/api/v1/publishers', (route) => route.fulfill({ json: { publishers: [] } }))
  await page.route('**/api/v1/family/members**', (route) => {
    const method = route.request().method()
    const path = new URL(route.request().url()).pathname
    calls.push(method + ' ' + path)
    if (method === 'GET')
      return route.fulfill({
        json: {
          accounts: [
            { id: 'core-account-sam', name: 'Sam Example', member: household.enrolled },
            { id: 'core-account-river', name: 'River Example', member: true },
          ],
        },
      })
    expect(path).toBe(corePath + '/core-account-sam')
    expect(['PUT', 'DELETE']).toContain(method)
    household.enrolled = method === 'PUT'
    if (method === 'DELETE') {
      household.incoming = false
      if (household.share) household.share = { ...household.share, active: false }
    }
    return route.fulfill({ status: 204 })
  })
  await page.route('**/api/apps/files/family/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const resource = url.pathname.slice(familyPath.length)
    calls.push(state.actor + ' ' + method + ' ' + resource)
    if (state.unavailable && resource === 'folders')
      return route.fulfill({ status: 503, json: { error: { message: 'Synthetic unavailable' } } })
    if (resource === 'folders') {
      if (method === 'POST') {
        const id = household.pilot
          ? 'pilot-folder-' + household.folders.size
          : household.folders.size === 0
            ? 'sam-folder'
            : 'sam-folder-' + household.folders.size
        const personal = folder(id, request.postDataJSON().name, true, true)
        household.folders.set(id, personal)
        household.entries.set(id, [])
        return route.fulfill({ status: 201, json: personal })
      }
      const myFolders = state.actor === 'sam' ? [...household.folders.values()] : []
      const share = household.share
      const personal = share && household.folders.get(share.folder)
      const sharedWithMe =
        state.actor === 'sam' && household.incoming
          ? [folder('river-folder', 'River shared', false, false)]
          : state.actor === 'river' && personal && share?.active
            ? [folder(personal.id, personal.name, false, share.access === 'edit')]
            : []
      return route.fulfill({ json: { myFolders, sharedWithMe } })
    }
    if (resource === 'members')
      return route.fulfill({ json: { members: [{ id: 'picker-river', name: 'River Example' }] } })
    const id = url.searchParams.get('folder') ?? ''
    if (resource === 'grants') {
      const share = household.share
      if (method === 'GET')
        return route.fulfill({ json: { grants: share?.folder === id ? [share] : [] } })
      if (method === 'PUT') {
        const data = request.postDataJSON()
        expect(data.member).toBe('picker-river')
        household.share = { folder: id, member: data.member, access: data.access, active: true }
      } else if (method === 'DELETE') {
        expect(url.searchParams.get('member')).toBe('picker-river')
        if (household.share) household.share = { ...household.share, active: false }
      }
      return route.fulfill({ status: 204 })
    }
    const path = url.searchParams.get('path') ?? ''
    const entries = household.entries.get(id) ?? []
    if (resource === 'entries') {
      const contents =
        url.searchParams.get('folder') === 'river-folder'
          ? [entry('River note.txt', 'file')]
          : entries
      const matching = contents.filter(
        (item) => item.path.split('/').slice(0, -1).join('/') === path,
      )
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const limit = Number(url.searchParams.get('limit') ?? 100)
      return route.fulfill({
        json: {
          entries: matching.slice(offset, offset + limit),
          total: matching.length,
          offset,
          limit,
        },
      })
    }
    if (resource === 'directories' && method === 'POST') {
      entries.push(entry(request.postDataJSON().path, 'directory'))
      return route.fulfill({ status: 204 })
    }
    if (resource === 'content') {
      if (method === 'PUT') {
        await state.holdUpload
        const bytes = request.postDataBuffer()
        expect(bytes).not.toBeNull()
        if (household.pilot) {
          // The built-preview fixture stores the actual synthetic upload so
          // native browser attachment navigation can retrieve those bytes.
          const response = await route.fetch()
          expect(response.status()).toBe(204)
        }
        household.content.set(id + '/' + path, bytes!)
        entries.push({ ...entry(path, 'file'), size: bytes!.length })
        return route.fulfill({ status: 204 })
      }
      const bytes = household.content.get(id + '/' + path)
      if (!bytes) return route.fulfill({ status: 404 })
      return route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="' + path.split('/').at(-1) + '"',
        },
        body: bytes,
      })
    }
    unexpected.push(method + ' ' + url.pathname)
    return route.abort()
  })
  return { state, calls, unexpected }
}

export async function checkPendingAreaUpload(
  page: Page,
  region: Locator,
  state: { holdUpload: Promise<void> | undefined },
  capture: (name: string) => Promise<void>,
) {
  const area = page.getByRole('group', { name: 'File area' })
  const my = area.getByRole('button', { name: 'My files', exact: true })
  const shared = area.getByRole('button', { name: 'Shared with me', exact: true })
  const storage = area.getByRole('button', { name: 'Shared storage', exact: true })
  let release!: () => void
  state.holdUpload = new Promise<void>((resolve) => {
    release = resolve
  })
  try {
    await region.getByRole('button', { name: 'Upload new file' }).click()
    await expect(
      page.getByText('Finish the current family change before switching file areas.'),
    ).toBeVisible()
    for (const control of [storage, shared, my]) await expect(control).toBeDisabled()
    await expect(my).toHaveAttribute('aria-pressed', 'true')
    await capture('pending-area')
  } finally {
    release()
    state.holdUpload = undefined
  }
  await expect(region.getByText('New file confirmed.')).toBeVisible()
  await expect(storage).toBeEnabled()
  await shared.click()
  await expect(region.getByRole('button', { name: 'River shared' })).toBeVisible()
  await my.click()
  await region.getByRole('button', { name: 'Recipe archive' }).click()
  await region.getByRole('button', { name: 'Open folder Documents' }).click()
  await expect(region.getByRole('button', { name: 'Download Fictional.txt' })).toBeVisible()
}
