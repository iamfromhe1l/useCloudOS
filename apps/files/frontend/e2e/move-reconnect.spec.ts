import { expect, test } from '@playwright/test'

for (const transition of ['offline then online', 'online alone']) {
  test('never resumes a pending move on ' + transition, async ({ page, context, colorScheme }) => {
    const viaInbox = transition === 'offline then online'
    const posts: string[] = []
    let release!: () => void
    const hold = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/api/apps/files/**', async (route) => {
      const url = new URL(route.request().url())
      if (route.request().method() === 'POST') {
        expect(url.pathname).toBe('/api/apps/files/move')
        posts.push(route.request().postDataJSON().source)
        await hold
        return route.fulfill({ status: 204 })
      }
      if (url.pathname.endsWith('/root'))
        return route.fulfill({
          json: {
            name: 'Shared storage',
            writable: true,
            availableBytes: 1024,
            totalBytes: 2048,
            maxUploadBytes: 1024,
          },
        })
      const entries = url.searchParams.get('path')
        ? []
        : ['Archive', 'One', 'Two'].map((name, i) => ({
            name,
            path: name,
            kind: i ? 'file' : 'directory',
            size: 12,
            modifiedAt: '2024-01-02T00:00:00Z',
          }))
      return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    })
    await page.goto('/e2e/fixture.html?theme=' + colorScheme)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    if (viaInbox) {
      await button('Archive').click()
      await expect(page.getByText(/No files here/)).toBeVisible()
      await button('View').click()
      await page.getByRole('menuitem', { name: 'Use this folder as session inbox' }).click()
      await button('Up one folder').click()
    }
    for (const name of ['Select items', 'One', 'Two', 'Move to…']) await button(name).click()
    const dialog = page.getByRole('dialog')
    await dialog
      .getByRole('button', {
        name: viaInbox ? 'Choose session inbox: Archive' : 'Archive',
        exact: true,
      })
      .click()
    await button('Review move here').click()
    const aborted = page.waitForEvent('requestfailed', (req) => req.url().endsWith('/move'))
    await button('Move 2 items').click()
    await expect.poll(() => posts).toEqual(['One'])
    if (transition === 'offline then online') {
      await context.setOffline(true)
      await context.setOffline(false)
    } else await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await aborted
    release()
    await expect(dialog.getByRole('status')).toHaveText('0 of 2 moved')
    await expect(dialog.getByText(/Outcome unknown/)).toBeVisible()
    await expect(dialog.getByText('Not attempted')).toBeVisible()
    await button('Close').click()
    await expect(button('Select items')).toBeFocused()
    expect(posts).toEqual(['One'])
  })
}
