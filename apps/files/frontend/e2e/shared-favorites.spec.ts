import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { ApplicationElement } from '@usecloud/app-sdk'

for (const theme of ['dark', 'light'] as const) {
  test(
    'personal Shared shortcuts recheck access without scanning or writing · ' + theme,
    async ({ page }, info) => {
      const calls: string[] = []
      let status = 200
      await page.route('**/api/apps/files/**', async (route) => {
        const url = new URL(route.request().url())
        const path = url.searchParams.get('path') ?? ''
        calls.push(route.request().method() + ' ' + url.pathname + ' ' + path)
        if (route.request().method() !== 'GET') return route.abort()
        if (url.pathname.endsWith('/root'))
          return route.fulfill({
            json: {
              name: 'Shared storage',
              writable: true,
              totalBytes: 4096,
              availableBytes: 3024,
              maxUploadBytes: 1024,
            },
          })
        if (!url.pathname.endsWith('/entries')) throw Error(url.pathname)
        if (path === 'Home/Letters' && status !== 200)
          return route.fulfill({
            status,
            json: { error: { code: 'UNAVAILABLE', message: 'Unable to open folder' } },
          })
        const leaf = path.endsWith('Letters')
        const names = leaf ? ['Note.txt'] : path ? ['Letters'] : ['Home', 'Work']
        const entries = names.map((name) => ({
          name,
          path: [path, name].filter(Boolean).join('/'),
          kind: leaf ? 'file' : 'directory',
          size: 10,
          modifiedAt: '2026-12-10T12:00:00Z',
        }))
        return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
      })
      await page.goto('/e2e/fixture.html?readonly&theme=' + theme)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const favorites = page.getByRole('region', { name: 'Shared favorites' })
      const compact = info.project.name.startsWith('compact')
      for (const parent of ['Home', 'Work']) {
        await button(parent).press('Enter')
        await button('Letters').press('Enter')
        await expect(button('Note.txt')).toBeVisible()
        if (compact && parent === 'Home')
          await page.getByText('Favorites · this session').press('Enter')
        const count = calls.length
        await button('Pin current folder').press('Enter')
        await expect(favorites.getByRole('heading')).toBeFocused()
        await expect(button('Open favorite ' + parent + '/Letters')).toBeVisible()
        expect(calls).toHaveLength(count)
        await button('Shared storage').press('Enter')
      }
      await expect(button('Home')).toBeVisible()
      await favorites.getByRole('heading').scrollIntoViewIfNeeded()
      await expect(button('Upload files')).toBeDisabled()
      await expect(button('Open favorite Home/Letters')).toBeVisible()
      await expect(button('Open favorite Work/Letters')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      if (process.env.FAVORITE_EVIDENCE)
        await page.screenshot({
          path:
            process.env.FAVORITE_EVIDENCE +
            '/' +
            (compact ? 'compact' : 'desktop') +
            '-' +
            theme +
            '.png',
          animations: 'disabled',
        })
      const result = await new AxeBuilder({ page })
        .include('usecloud-files-v0-7-0')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(result.violations).toEqual([])
      const home = button('Open favorite Home/Letters')
      status = 404
      await home.press('Enter')
      await expect(
        page
          .getByRole('navigation', { name: 'Storage path' })
          .getByRole('button', { name: 'Letters' }),
      ).toBeFocused()
      await expect(favorites.getByText('Folder not found')).toBeVisible()
      await expect(button('Note.txt')).toHaveCount(0)
      status = 403
      await home.press('Enter')
      await expect(favorites.getByText('Access denied')).toBeVisible()
      await button('Unpin Home/Letters').press('Enter')
      await expect(button('Note.txt')).toHaveCount(0)
      await expect(button('Pin current folder')).toHaveCount(0)
      status = 200
      await button('Retry').press('Enter')
      await expect(button('Note.txt')).toBeVisible()
      await button('Pin current folder').press('Enter')
      await button('Unpin Home/Letters').press('Enter')
      await expect(favorites.getByRole('heading')).toBeFocused()
      await expect(home).toHaveCount(0)
      await page.keyboard.press('Tab')
      await expect(button('Pin current folder')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(button('Open favorite Work/Letters')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(favorites.getByText('Current folder')).toBeVisible()
      const access = async (permissions: string[]) =>
        page.locator('usecloud-files-v0-7-0').evaluate((el, permissions) => {
          const app = el as ApplicationElement
          app.host = { ...app.host, permissions }
        }, permissions)
      await access([])
      await expect(page.getByText(/Shared storage permission is required/)).toBeVisible()
      await access(['storage.shared.read'])
      await expect(button('Home')).toBeVisible()
      await expect(page.getByText('Work/Letters', { exact: true })).toHaveCount(0)
      expect(calls.every((call) => call.startsWith('GET '))).toBe(true)
    },
  )
}

test('a denied root hides a favorite even when its entries refresh successfully', async ({
  page,
  colorScheme,
}, info) => {
  let denied = false
  let refreshed = false
  await page.clock.install()
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() !== 'GET') throw Error('Unexpected write')
    if (url.pathname.endsWith('/root')) {
      if (denied)
        return route.fulfill({
          status: 403,
          json: { error: { code: 'DENIED', message: 'Root unavailable' } },
        })
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          totalBytes: 4096,
          availableBytes: 3024,
          maxUploadBytes: 1024,
        },
      })
    }
    if (!url.pathname.endsWith('/entries')) throw Error(url.pathname)
    const folder = url.searchParams.get('path')
    const item = folder
      ? { name: 'Note.txt', path: 'Work/Note.txt', kind: 'file' }
      : { name: 'Work', path: 'Work', kind: 'directory' }
    await route.fulfill({
      json: {
        entries: [{ ...item, size: 10, modifiedAt: '2026-12-10T12:00:00Z' }],
        total: 1,
        offset: 0,
        limit: 100,
      },
    })
    if (denied && folder === 'Work') refreshed = true
  })
  await page.goto('/e2e/fixture.html?theme=' + colorScheme)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Work').press('Enter')
  await expect(button('Note.txt')).toBeVisible()
  if (info.project.name.startsWith('compact'))
    await page.getByText('Favorites · this session').press('Enter')
  await button('Pin current folder').press('Enter')
  await expect(button('Upload files')).toBeEnabled()
  await page.clock.fastForward(6000)
  denied = true
  await page.evaluate(() => {
    window.dispatchEvent(new Event('offline'))
    window.dispatchEvent(new Event('online'))
  })
  await expect.poll(() => refreshed).toBe(true)
  await expect(page.getByText('Access denied', { exact: true })).toBeVisible()
  await expect(button('Note.txt')).toHaveCount(0)
  await expect(button('Upload files')).toBeDisabled()
  await expect(button('New folder')).toBeDisabled()
  denied = false
  await button('Open favorite Work').press('Enter')
  await expect(button('Note.txt')).toBeVisible()
  await expect(button('Upload files')).toBeEnabled()
})
