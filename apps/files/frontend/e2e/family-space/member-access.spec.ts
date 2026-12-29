import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

async function openReport(page: Page, theme: string) {
  const state = {
    denial: 0,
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
    if (route === 'folders')
      return r.fulfill({
        json: {
          myFolders: [folder(state.folder, state.name), folder('photos', 'Summer photos')],
          sharedWithMe: [],
        },
      })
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
            id === 'plans'
              ? [
                  { member: 'first', access: 'edit', active: !state.revoked },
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

test('Only confirmed grants are grouped locally. Return to the same member and folder after review', async ({
  page,
  colorScheme,
}) => {
  const { area, button, history, edit, refresh } = await openReport(page, colorScheme!)
  const reads = ['GET folders', 'GET grants plans', 'GET grants photos', 'GET members']
  expect(history).toEqual(reads)
  await expect(area.getByRole('listitem')).toHaveCount(3)
  const review = button('Review access for Weekend · Alex · 1')
  await expect(button('Review access for Weekend · Alex · 2')).toBeVisible()
  await edit.press('Enter')
  await expect(area.getByRole('listitem')).toHaveCount(1)
  await expect(area.getByText('Alex · 2')).toHaveCount(0)
  await area.getByText('By folder', { exact: true }).press('Enter')
  await expect(area.getByRole('listitem')).toHaveCount(3)
  await area.getByText('By member', { exact: true }).press('Enter')
  await expect(edit).toHaveAttribute('aria-pressed', 'true')
  expect(history).toEqual(reads)
  await refresh.press('Enter')
  await expect(review).toBeVisible()
  await expect(refresh).toBeFocused()
  expect(history).toEqual([...reads, ...reads])
  await review.press('Enter')
  const back = button('Back to shared by me')
  await expect(button('Remove access for Alex · 1')).toBeVisible()
  await back.press('Enter')
  await expect(review).toBeFocused()
  await expect(edit).toHaveAttribute('aria-pressed', 'true')
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  await review.press('Enter')
  await button('Remove access for Alex · 1').press('Enter')
  await expect(button('Cancel')).toBeFocused()
  const writes = () => history.filter((item) => !item.startsWith('GET '))
  expect(writes()).toEqual([])
  await button('Confirm removal').press('Enter')
  await expect(area.getByText('Access removed for Alex · 1.')).toBeVisible()
  await back.press('Enter')
  await expect(area.getByText('No members have Edit access.')).toBeVisible()
  await expect(area.getByRole('heading', { name: 'Shared by me' })).toBeFocused()
  await button('Edit only (0)').press('Enter')
  await expect(area.getByRole('listitem')).toHaveCount(2)
  await expect(area).not.toContainText('Alex · 1')
  expect(writes()).toEqual(['DELETE grants plans first'])
  expect(history.some((item) => item.includes('entries'))).toBe(false)
})

test('Incomplete, denied, offline and replaced folder reports never reuse names or counts', async ({
  page,
  colorScheme,
  context,
}) => {
  const { area, state, refresh, edit } = await openReport(page, colorScheme!)
  const hidden = async () => {
    await expect(area).not.toContainText(
      /Alex|Weekend|Edit only|Summer photos|No personal folders|No members/,
    )
    await expect(area.getByRole('listitem')).toHaveCount(0)
  }
  let resume!: () => void
  state.hold = new Promise<void>((r) => {
    resume = r
  })
  await refresh.press('Enter')
  await expect(area.getByText('Checking folder access…')).toBeVisible()
  await hidden()
  state.denial = 403
  resume()
  await expect(area.getByRole('alert')).toContainText('unavailable')
  await hidden()
  state.denial = 0
  state.missing = true
  const incomplete = page.waitForResponse('**/family/members')
  await refresh.press('Enter')
  await incomplete
  await expect(area.getByRole('alert')).toContainText('unavailable')
  await hidden()
  state.missing = false
  await refresh.press('Enter')
  await expect(edit).toBeVisible()
  await context.setOffline(true)
  await refresh.press('Enter')
  await expect(area.getByRole('alert')).toContainText('paused')
  await hidden()
  state.folder = 'replacement'
  await context.setOffline(false)
  await expect(area.getByText('Summer photos')).toBeVisible()
  await expect(area).not.toContainText(/Weekend|Alex · 1/)
  await expect(area.getByText('Edit only (0)')).toBeVisible()
})

test('Discard the report when the Family permission disappears during refresh', async ({
  page,
  colorScheme,
}) => {
  const { area, state, refresh, history } = await openReport(page, colorScheme!)
  let release!: () => void
  state.hold = new Promise<void>((r) => {
    release = r
  })
  const reads = history.length
  await refresh.press('Enter')
  await expect.poll(() => history.length).toBe(reads + 3)
  await page.locator('usecloud-files-v0-7-0').evaluate((host) => {
    const app = host as import('@usecloud/app-sdk').ApplicationElement
    app.host = { ...app.host, permissions: ['storage.shared.read'] }
  })
  await expect(area).toHaveCount(0)
  release()
  await expect(page.getByRole('button', { name: 'My files', exact: true })).toHaveCount(0)
  await expect(page.getByText(/Alex|Edit only|Summer photos/)).toHaveCount(0)
  expect(history.slice(reads)).toEqual(['GET folders', 'GET grants plans', 'GET grants photos'])
})

test('A long folder remains identifiable across resize and disappears on session loss', async ({
  page,
  colorScheme,
}) => {
  const { area, state, refresh, edit, button, history } = await openReport(page, colorScheme!)
  state.name = 'Weekend' + 'Archive'.repeat(20) + '最終'
  await refresh.press('Enter')
  const review = button('Review access for ' + state.name + ' · Alex · 1')
  await expect(review).toBeVisible()
  const calls = history.slice()
  await edit.press('Enter')
  await review.focus()
  await page.setViewportSize({ width: 320, height: 844 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await expect(review).toBeFocused()
  await expect(area.getByText(state.name, { exact: true })).toBeVisible()
  expect(await area.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  expect(history).toEqual(calls)
  state.denial = 401
  await refresh.press('Enter')
  await expect(area.getByRole('alert')).toContainText('unavailable')
  await expect(area).not.toContainText(/Alex|Weekend|Edit only|Summer photos/)
  expect(history.slice(calls.length)).toEqual([
    'GET folders',
    'GET grants plans',
    'GET grants photos',
  ])
})
