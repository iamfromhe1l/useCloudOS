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
export async function familySpaceFixture(page: Page, baseURL: string | undefined, theme: string) {
  const unexpected: string[] = []
  const calls: string[] = []
  const state = {
    actor: 'admin' as Actor,
    enrolled: false,
    incoming: true,
    unavailable: false,
    holdUpload: undefined as Promise<void> | undefined,
  }
  let personal: ReturnType<typeof folder> | undefined
  const entries: Entry[] = []
  let share: { member: string; access: Access; active: boolean } | undefined
  const familyOffered = () =>
    state.actor === 'river' ||
    state.actor === 'replacement' ||
    (state.actor === 'sam' && state.enrolled)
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
            { id: 'core-account-sam', name: 'Sam Example', member: state.enrolled },
            { id: 'core-account-river', name: 'River Example', member: true },
          ],
        },
      })
    expect(path).toBe(corePath + '/core-account-sam')
    expect(['PUT', 'DELETE']).toContain(method)
    state.enrolled = method === 'PUT'
    if (method === 'DELETE') {
      state.incoming = false
      if (share) share = { ...share, active: false }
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
        personal = folder('sam-folder', request.postDataJSON().name, true, true)
        return route.fulfill({ status: 201, json: personal })
      }
      const myFolders = state.actor === 'sam' && personal ? [personal] : []
      const sharedWithMe =
        state.actor === 'sam' && state.incoming
          ? [folder('river-folder', 'River shared', false, false)]
          : state.actor === 'river' && personal && share?.active
            ? [folder(personal.id, personal.name, false, share.access === 'edit')]
            : []
      return route.fulfill({ json: { myFolders, sharedWithMe } })
    }
    if (resource === 'members')
      return route.fulfill({ json: { members: [{ id: 'picker-river', name: 'River Example' }] } })
    if (resource === 'grants') {
      if (method === 'GET') return route.fulfill({ json: { grants: share ? [share] : [] } })
      if (method === 'PUT') {
        const data = request.postDataJSON()
        expect(data.member).toBe('picker-river')
        share = { member: data.member, access: data.access, active: true }
      } else if (method === 'DELETE') {
        expect(url.searchParams.get('member')).toBe('picker-river')
        if (share) share = { ...share, active: false }
      }
      return route.fulfill({ status: 204 })
    }
    const path = url.searchParams.get('path') ?? ''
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
        entries.push(entry(path, 'file'))
        return route.fulfill({ status: 204 })
      }
      return route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="Fictional.txt"',
        },
        body: 'Fictional content only',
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
