import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const outcome of ['shared', 'outside', 'neither']) {
  test('Family access removal with Download focused: ' + outcome, async ({ page, colorScheme }) => {
    const calls: string[] = []
    await page.route('**/api/apps/files/**', (route) => {
      const url = new URL(route.request().url())
      const path = url.pathname.slice('/api/apps/files/'.length)
      calls.push(route.request().method() + ' ' + path)
      const file = {
        name: 'Note.txt',
        path: 'Note.txt',
        kind: 'file',
        size: 10,
        modifiedAt: '2026-01-01T00:00:00Z',
      }
      const entries = path === 'family/entries' ? [file] : []
      const json =
        path === 'root'
          ? { name: 'Shared', writable: false }
          : path === 'family/folders'
            ? {
                myFolders: [],
                sharedWithMe: [
                  {
                    id: 'one',
                    name: 'Plans',
                    owned: false,
                    capabilities: { view: true, edit: false, share: false, delete: false },
                  },
                ],
              }
            : { entries, offset: 0, limit: 100, total: entries.length }
      return route.fulfill({ json })
    })
    await page.goto('/e2e/fixture.html?family=1&readonly=1&theme=' + colorScheme)
    const app = page.locator('usecloud-files-v0-7-0')
    const button = (name: string) => app.getByRole('button', { name, exact: true })
    await button('Shared with me').press('Enter')
    await button('Plans').press('Enter')
    const download = button('Download Note.txt')
    await download.focus()
    await expect(download).toBeFocused()
    if (outcome === 'outside')
      await page.evaluate(() => {
        const outside = document.createElement('button')
        outside.textContent = 'Outside'
        document.body.prepend(outside)
        outside.focus()
      })
    const before = calls.length
    await app.evaluate((host, shared) => {
      const element = host as import('@usecloud/app-sdk').ApplicationElement
      element.host = { ...element.host, permissions: shared ? ['storage.shared.read'] : [] }
    }, outcome !== 'neither')
    await expect(download).toHaveCount(0)
    await expect(app.getByText(/Note\.txt|Plans/)).toHaveCount(0)
    if (outcome === 'neither') {
      await expect(app.getByText(/Shared storage permission is required/)).toBeVisible()
      await expect(button('Go to folder')).toHaveCount(0)
      await expect(app.getByRole('group', { name: 'Files', exact: true })).toBeFocused()
      expect(calls).toHaveLength(before)
    } else if (outcome === 'outside') {
      await expect(page.getByRole('button', { name: 'Outside' })).toBeFocused()
    } else {
      const target = button('Go to folder')
      await expect(target).toBeFocused()
      await expect(target).toBeInViewport({ ratio: 1 })
      expect(
        (await new AxeBuilder({ page }).include('usecloud-files-v0-7-0').analyze()).violations,
      ).toEqual([])
    }
    expect(calls.filter((x) => x.includes('family/'))).toEqual([
      'GET family/folders',
      'GET family/entries',
    ])
  })
}
