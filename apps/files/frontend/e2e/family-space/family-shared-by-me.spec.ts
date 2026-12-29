import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('Owner reviews outgoing access, refreshes incomplete reads and explicitly revokes', async ({
  page,
  colorScheme,
}, info) => {
  const folder = (id: string, name: string) => ({
    id,
    name,
    owned: true,
    capabilities: { view: true, edit: true, share: true, delete: false },
  })
  const mine = [folder('plans', 'Weekend plans'), folder('private', 'Personal notes')]
  const members = [
    { id: 'one', name: 'Alex' },
    { id: 'two', name: 'Sam' },
  ]
  let active = ['one', 'two']
  let fail = false
  let foldersUnavailable = false
  const reads: string[] = [],
    writes: string[] = [],
    unexpected: string[] = []
  await page.route('**/api/apps/files/root', (r) =>
    r.fulfill({ json: { name: 'Shared', writable: false } }),
  )
  await page.route('**/api/apps/files/entries**', (r) =>
    r.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } }),
  )
  await page.route('**/api/apps/files/family/**', (r) => {
    const req = r.request(),
      url = new URL(req.url()),
      id = url.searchParams.get('folder') ?? ''
    if (req.method() !== 'GET') {
      writes.push(
        req.method() + ' ' + url.pathname + ' ' + id + ' ' + url.searchParams.get('member'),
      )
      if (req.method() === 'DELETE')
        active = active.filter((m) => m !== url.searchParams.get('member'))
      return r.fulfill({ status: 204 })
    }
    switch (url.pathname.split('/').at(-1)) {
      case 'folders':
        if (foldersUnavailable) return r.fulfill({ status: 503 })
        return r.fulfill({
          json: {
            myFolders: mine,
            sharedWithMe: [{ ...folder('other', 'Incoming'), owned: false }],
          },
        })
      case 'members':
        return r.fulfill({ json: { members } })
      case 'grants':
        reads.push(id)
        if (fail && id === 'private') return r.fulfill({ status: 503 })
        return r.fulfill({
          json: {
            grants:
              id === 'plans'
                ? active.map((member) => ({
                    member,
                    active: true,
                    access: member === 'one' ? 'view' : 'edit',
                  }))
                : [{ member: 'former', active: false, access: 'edit' }],
          },
        })
      default:
        unexpected.push(url.pathname)
        return r.abort()
    }
  })
  await page.goto('/e2e/fixture.html?family=1&theme=' + colorScheme)
  const host = 'usecloud-files-v0-7-0',
    app = page.locator(host)
  const button = (name: string) => app.getByRole('button', { name, exact: true })
  await button('My files').click()
  const trigger = button('Shared by me')
  await expect(trigger).toBeVisible()
  expect(reads).toEqual([])
  await trigger.press('Enter')
  const view = app.getByRole('region', { name: 'Outgoing folder access' })
  const review = button('Review access for Weekend plans')
  await expect(review).toBeVisible()
  await expect(view.getByRole('heading', { name: 'Shared by me' })).toBeFocused()
  await expect(view.getByRole('listitem')).toHaveText(['AlexView', 'SamEdit'])
  await expect(view).not.toContainText(/Incoming|Personal notes|former/)
  expect(reads).toEqual(['plans', 'private'])
  const axe = await new AxeBuilder({ page })
    .include(host)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  if (process.env.FILES_SHARING_EVIDENCE)
    await page.screenshot({
      path: process.env.FILES_SHARING_EVIDENCE + '/' + info.project.name + '.png',
    })
  const refresh = button('Refresh access')
  fail = true
  await refresh.click()
  await expect(view.getByRole('alert')).toContainText('out of date')
  await expect(view).not.toContainText(/Alex|Sam|No personal folders/)
  fail = false
  await refresh.press('Enter')
  await expect(review).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(review).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(view.getByRole('heading', { name: 'Weekend plans' })).toBeFocused()
  const revalidate = () => page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  foldersUnavailable = true
  await revalidate()
  await expect(view.getByRole('alert')).toContainText('unavailable')
  foldersUnavailable = false
  await refresh.press('Enter')
  await expect(refresh).toHaveCount(0)
  await expect(view.getByRole('heading', { name: 'Weekend plans' })).toBeFocused()
  foldersUnavailable = true
  await revalidate()
  await expect(refresh).toBeVisible()
  const back = button('Back to shared by me')
  await refresh.press('Shift+Tab')
  await expect(back).toBeFocused()
  foldersUnavailable = false
  await revalidate()
  await expect(refresh).toHaveCount(0)
  await expect(back).toBeFocused()
  expect(writes).toEqual([])
  await button('Remove access for Alex').click()
  await expect(button('Cancel')).toBeFocused()
  expect(writes).toEqual([])
  await button('Confirm removal').press('Enter')
  await expect(view.getByText('Access removed for Alex.')).toBeVisible()
  await button('Back to shared by me').click()
  await expect(view.getByRole('listitem')).toHaveText(['SamEdit'])
  active = []
  await refresh.click()
  await expect(view.getByText(/No personal folders are currently shared/)).toBeVisible()
  await button('Back to My files').click()
  await expect(trigger).toBeFocused()
  fail = true
  await trigger.press('Enter')
  await expect(view.getByRole('alert')).toContainText('Current sharing information is unavailable')
  await expect(view).not.toContainText(/out of date|No personal folders/)
  expect(writes).toEqual(['DELETE /api/apps/files/family/grants plans one'])
  expect(unexpected).toEqual([])
  expect([...new Set(reads)]).toEqual(['plans', 'private'])
})

test('Switching to My files does not reclaim focus from the next action', async ({ page }) => {
  await page.route('**/api/apps/files/root', (r) =>
    r.fulfill({ json: { name: 'Shared', writable: false } }),
  )
  await page.route('**/api/apps/files/entries**', (r) =>
    r.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } }),
  )
  await page.route('**/api/apps/files/family/folders**', (r) =>
    r.fulfill({ json: { myFolders: [], sharedWithMe: [] } }),
  )
  await page.goto('/e2e/fixture.html?family=1')
  const app = page.locator('usecloud-files-v0-7-0')
  // Move focus after React commits the area switch, before the next paint.
  await app.evaluate((host) => {
    const root = host.shadowRoot!
    const observer = new MutationObserver(() => {
      const next = Array.from(root.querySelectorAll('button')).find(
        (item) => item.textContent?.trim() === 'Shared by me',
      )
      if (!next) return
      observer.disconnect()
      next.focus()
    })
    observer.observe(root, { childList: true, subtree: true })
  })
  await app.getByRole('button', { name: 'My files', exact: true }).click()
  await app.getByRole('button', { name: 'Shared by me' }).evaluate(async () => {
    await new Promise(requestAnimationFrame)
  })
  await expect(app.getByRole('button', { name: 'Shared by me' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(app.getByRole('region', { name: 'Outgoing folder access' })).toBeVisible()
})
