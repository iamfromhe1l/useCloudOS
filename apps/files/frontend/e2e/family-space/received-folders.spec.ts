import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('finds an incoming folder by permission and name without probing other folders', async ({
  page,
  colorScheme,
}, info) => {
  const folder = (id: string, edit: boolean) => ({
    id,
    name: 'Фото',
    owned: false,
    capabilities: { view: true, edit, share: false, delete: false },
  })
  const calls: string[] = []
  let revoked = false
  await page.route('**/api/apps/files/root', (route) =>
    route.fulfill({ json: { name: 'Shared', writable: false } }),
  )
  await page.route('**/api/apps/files/entries**', (route) =>
    route.fulfill({ json: { entries: [], offset: 0, limit: 100, total: 0 } }),
  )
  await page.route('**/api/apps/files/family/**', (route) => {
    const req = route.request(),
      url = new URL(req.url())
    calls.push(
      req.method() + ' ' + url.pathname.split('/').pop() + (url.searchParams.get('folder') ?? ''),
    )
    if (url.pathname.endsWith('/folders'))
      return route.fulfill({
        json: {
          myFolders: [],
          sharedWithMe: revoked ? [] : [folder('b', true), folder('a', false)],
        },
      })
    if (url.pathname.endsWith('/entries'))
      return revoked
        ? route.fulfill({ status: 403, json: {} })
        : route.fulfill({ json: { entries: [], offset: 0, total: 0, limit: 100 } })
    return route.abort()
  })
  await page.goto('/e2e/fixture.html?family=1&theme=' + colorScheme)
  const app = page.locator('usecloud-files-v0-7-0')
  const button = (name: string) => app.getByRole('button', { name, exact: true })
  await button('Shared with me').press('Enter')
  const field = app.getByLabel('Find a folder')
  await field.fill('фОТо')
  await app.getByLabel('My access').selectOption('edit')
  await expect(button('Фото · 1')).toHaveCount(0)
  const edit = button('Фото · 2')
  await expect(edit).toHaveAccessibleDescription('Can edit')
  expect(calls).toEqual(['GET folders'])
  expect(
    (await new AxeBuilder({ page }).include('usecloud-files-v0-7-0').analyze()).violations,
  ).toEqual([])
  await edit.press('Enter')
  await expect(app.getByText('This folder is empty')).toBeVisible()
  await expect(button('Manage sharing')).toHaveCount(0)
  await app
    .getByRole('region', { name: 'Family files' })
    .getByRole('button', { name: 'Shared with me', exact: true })
    .press('Enter')
  await expect(edit).toBeFocused()
  await page.screenshot({ path: info.outputPath('incoming.png') })
  await field.fill('no match')
  await expect(app.getByText(/No matching folders/)).toBeVisible()
  await field.press('Escape')
  await expect(field).toBeFocused()
  await expect(app.getByLabel('My access')).toHaveValue('all')
  revoked = true
  await button('Фото · 1').press('Enter')
  await expect(button('Refresh folders')).toBeFocused()
  await expect(app.getByText(/Фото/)).toHaveCount(0)
  await button('Refresh folders').press('Enter')
  await expect(app.getByText('No folders shared with you')).toBeVisible()
  await expect(app.getByRole('heading', { name: 'Shared with me' })).toBeFocused()
  expect(calls).toEqual(['GET folders', 'GET entriesb', 'GET entriesa', 'GET folders'])
})

test('equal grants and a real spaced suffix keep exact keyboard targets across refresh', async ({
  page,
  colorScheme,
}) => {
  const rows = ['Фото', 'Фото', 'Фото  · 1', 'Café été', 'Café  été'].map((name, i) => ({
    id: ['a', 'b', 'c', 'd', 'e'][i],
    name,
    owned: false,
    capabilities: { view: true, edit: false, share: false, delete: false },
  }))
  const calls: string[] = []
  await page.route('**/api/apps/files/root', (r) =>
    r.fulfill({ json: { name: 'Shared', writable: false } }),
  )
  await page.route('**/api/apps/files/entries**', (r) =>
    r.fulfill({ json: { entries: [], offset: 0, limit: 100, total: 0 } }),
  )
  await page.route('**/api/apps/files/family/**', (r) => {
    const u = new URL(r.request().url())
    calls.push(r.request().method() + ' ' + (u.searchParams.get('folder') ?? 'folders'))
    return r.fulfill({
      json: u.pathname.endsWith('/folders')
        ? { myFolders: [], sharedWithMe: rows.reverse() }
        : { entries: [], offset: 0, limit: 100, total: 0 },
    })
  })
  await page.goto('/e2e/fixture.html?family=1&theme=' + colorScheme)
  const app = page.locator('usecloud-files-v0-7-0')
  await app.getByRole('button', { name: 'Shared with me', exact: true }).press('Enter')
  const region = app.getByRole('region', { name: 'Family files' })
  const btn = (name: string) => region.getByRole('button', { name, exact: true })
  for (const pass of [0, 1]) {
    if (pass) await btn('Refresh folders').press('Enter')
    await region.getByLabel('Find a folder').fill('фото')
    await region.getByLabel('My access').selectOption('view')
    for (const n of [1, 2, 3]) {
      const target = btn('Фото · ' + n)
      await expect(target).toHaveCount(1)
      await target.press('Enter')
      await expect(region.getByText('This folder is empty')).toBeVisible()
      await btn('Shared with me').press('Enter')
      await expect(target).toBeFocused()
    }
    await region.getByLabel('Find a folder').fill(pass ? 'Cafe\u0301   été' : 'Café été')
    await expect(region.getByRole('listitem')).toHaveCount(2)
    for (const n of [1, 2]) {
      const target = btn('Café été · ' + n)
      await target.press('Enter')
      await expect(region.getByText('This folder is empty')).toBeVisible()
      await btn('Shared with me').press('Enter')
      await expect(target).toBeFocused()
    }
  }
  expect(calls).toEqual([
    'GET folders',
    'GET c',
    'GET a',
    'GET b',
    'GET d',
    'GET e',
    'GET folders',
    'GET c',
    'GET a',
    'GET b',
    'GET d',
    'GET e',
  ])
})
