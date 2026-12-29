import { expect, type Page } from '@playwright/test'

export async function openReport(page: Page, theme: string) {
  const state = {
    foldersHold: undefined as Promise<void> | undefined,
    denial: 0,
    twins: false,
    reverse: false,
    collision: false,
    name: 'Weekend',
    missing: false,
    revoked: false,
    folder: 'plans',
    hold: undefined as Promise<void> | undefined,
  }
  const history: string[] = []
  const folder = (id: string, name: string) => ({
    id,
    name,
    owned: true,
    capabilities: { view: true, edit: true, share: true, delete: false },
  })
  await page.route('**/api/apps/files/root', (r) =>
    r.fulfill({ json: { name: 'Shared', writable: false } }),
  )
  await page.route('**/api/apps/files/entries**', (r) =>
    r.fulfill({ json: { entries: [], offset: 0, total: 0, limit: 100 } }),
  )
  await page.route('**/api/apps/files/family/**', async (r) => {
    const url = new URL(r.request().url()),
      route = url.pathname.split('/').at(-1),
      id = url.searchParams.get('folder')
    const method = r.request().method()
    history.push([method, route, id, url.searchParams.get('member')].filter(Boolean).join(' '))
    if (
      method === 'DELETE' &&
      route === 'grants' &&
      id === 'plans' &&
      url.searchParams.get('member') === 'first'
    ) {
      state.revoked = true
      return r.fulfill({ status: 204 })
    }
    if (method !== 'GET') return r.abort()
    if (route === 'folders') {
      await state.foldersHold
      return r.fulfill({
        json: {
          myFolders: state.twins
            ? [
                ...(state.reverse ? ['photos', 'plans'] : ['plans', 'photos']).map((id) =>
                  folder(id, 'Weekend plans'),
                ),
                ...(state.collision ? [folder('hidden', 'Weekend plans · 1')] : []),
              ]
            : [folder(state.folder, state.name), folder('photos', 'Summer photos')],
          sharedWithMe: [],
        },
      })
    }
    if (route === 'members')
      return r.fulfill({
        json: {
          members: [
            { id: 'second', name: 'Alex' },
            ...(state.missing ? [] : [{ id: 'first', name: 'Alex' }]),
          ],
        },
      })
    if (route === 'grants') {
      if (id === 'photos') {
        await state.hold
        if (state.denial) return r.fulfill({ status: state.denial })
      }
      return r.fulfill({
        json: {
          grants:
            id === 'plans' || (state.twins && id === 'photos')
              ? [
                  { member: 'first', access: 'edit', active: id !== 'plans' || !state.revoked },
                  { member: 'second', access: 'view', active: true },
                ]
              : id === 'photos'
                ? [{ member: 'second', access: 'view', active: true }]
                : [],
        },
      })
    }
    return r.abort()
  })
  await page.goto('/e2e/fixture.html?family=1&theme=' + theme)
  const app = page.locator('usecloud-files-v0-7-0')
  const button = (name: string) => app.getByRole('button', { name, exact: true })
  await button('My files').click()
  await expect(button('Shared by me')).toBeVisible()
  await expect(app.getByText('Summer photos', { exact: true })).toBeVisible()
  expect(history).toEqual(['GET folders'])
  history.length = 0
  await button('Shared by me').press('Enter')
  const area = app.getByRole('region', { name: 'Outgoing folder access' })
  await area.getByText('By member', { exact: true }).press('Enter')
  const edit = button('Edit only (1)')
  await expect(edit).toBeVisible()
  return { state, history, area, button, edit, refresh: button('Refresh access') }
}
