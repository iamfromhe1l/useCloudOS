import { expect, test } from '@playwright/test'
import { filesFixture } from './files-fixture'

test('do not continue a Shared move while reconnect is checking a changed account', async ({
  page,
  context,
}) => {
  await filesFixture(page, 'dark')
  const entries = ['Archive', 'One.txt', 'Two.txt'].map((name, i) => ({
    name,
    path: name,
    kind: i ? 'file' : 'directory',
    size: 12,
    modifiedAt: '2024-01-02T00:00:00Z',
  }))
  await page.route('**/api/apps/files/entries?*', (route) => {
    const list = new URL(route.request().url()).searchParams.get('path') ? [] : entries
    return route.fulfill({ json: { entries: list, total: list.length, limit: 100, offset: 0 } })
  })
  const events: string[] = []
  let finishMove!: () => void
  const move = new Promise<void>((r) => {
    finishMove = r
  })
  let finishSession!: () => void
  const session = new Promise<void>((r) => {
    finishSession = r
  })
  const posts: string[] = []
  await page.route('**/api/apps/files/move', async (route) => {
    expect(route.request().method()).toBe('POST')
    const source = route.request().postDataJSON().source
    events.push('POST ' + source)
    posts.push(source)
    await move
    await route.fulfill({ status: 204 })
  })
  await page.goto('/apps/files')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  for (const name of ['Select items', 'One.txt', 'Two.txt', 'Move to…']) await button(name).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click()
  await button('Review move here').click()
  await button('Move 2 items').click()
  await expect.poll(() => posts.length).toBe(1)
  await context.setOffline(true)
  const gate = page.locator('dialog[open]')
  await expect(gate).toBeVisible()
  await expect(gate).toContainText('You’re offline')
  console.log('aria-hidden', await gate.getAttribute('aria-hidden'))
  let reads = 0
  await page.route('**/api/v1/session', async (route) => {
    reads++
    events.push('GET session')
    await session
    await route.fulfill({ json: { id: 'next', username: 'next', role: 'admin' } })
  })
  await context.setOffline(false)
  await expect.poll(() => reads).toBe(1)
  await expect(gate).toContainText('Checking your connection…')
  events.push('first response released')
  finishMove()
  await Promise.race([
    page.waitForRequest('**/api/apps/files/move', { timeout: 0 }),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ])
  events.push('session response released')
  finishSession()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeAttached()
  await expect(page.locator('usecloud-files-v0-7-0')).toHaveCount(0)
  await expect(page.getByText('One.txt', { exact: true })).toHaveCount(0)
  console.log(events)
  expect(posts).toEqual(['One.txt'])
})
