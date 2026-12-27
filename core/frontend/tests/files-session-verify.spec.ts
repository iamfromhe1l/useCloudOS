import { expect, test } from '@playwright/test'

import { filesFixture } from './files-fixture'

for (const [scenario, id, role] of [
  ['subject', 'next', 'admin'],
  ['role', 'development', 'user'],
  ['same', 'development', 'admin'],
] as const) {
  test('stop queued moves during session verification: ' + scenario, async ({ page, context }) => {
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
    let verification: 'initial' | 'held' | 'released' = 'initial'
    page.on('request', (req) => {
      if (new URL(req.url()).pathname === '/api/apps/files/move')
        events.push('request ' + req.postDataJSON().source + ' ' + verification)
    })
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
      events.push('intercept ' + source + ' ' + verification)
      posts.push(source)
      await move
      await route.fulfill({ status: 204 })
    })
    await page.goto('/apps/files')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    for (const name of ['Select items', 'One.txt', 'Two.txt', 'Move to…'])
      await button(name).click()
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
      await route.fulfill({ json: { id, username: id, role } })
    })
    verification = 'held'
    await context.setOffline(false)
    await expect.poll(() => reads).toBe(1)
    await expect(gate).toContainText('Checking your connection…')
    events.push('first response released')
    finishMove()
    // The queue is terminal or the app has unmounted. Never release on a timer.
    const app = page.locator('usecloud-files-v0-7-0')
    await expect
      .poll(
        async () =>
          (await app.count()) === 0 ||
          (await app.locator('[role=dialog]').getByText('Close', { exact: true }).count()) === 1,
      )
      .toBe(true)
    await expect(gate).toContainText('Checking your connection…')
    const beforeRelease = posts.slice()
    events.push('session response released')
    verification = 'released'
    finishSession()
    if (scenario === 'same') {
      await expect(gate).toHaveCount(0)
      await expect(page).toHaveURL(/\/apps\/files$/)
      await expect(app).toBeAttached()
    } else {
      await expect(page).toHaveURL(/\/$/)
      await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeAttached()
      await expect(page.locator('usecloud-files-v0-7-0')).toHaveCount(0)
      await expect(page.getByText('One.txt', { exact: true })).toHaveCount(0)
    }
    console.log(scenario, events)
    expect.soft(beforeRelease, 'before session release').toEqual(['One.txt'])
    expect(posts).toEqual(['One.txt'])
  })
}
