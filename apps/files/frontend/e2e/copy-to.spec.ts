import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { ApplicationElement } from '@usecloud/app-sdk'

for (const scenario of ['conflict', 'revoke', 'disconnect', 'read-only'] as const) {
  test(
    'copies into a reviewed Shared folder: ' + scenario,
    async ({ page, colorScheme, context }, info) => {
      const entries = ['Archive', 'Shortcut', 'Budget.csv', 'Notes.txt'].map((name, i) => ({
        name,
        path: name,
        kind: i === 0 ? 'directory' : i === 1 ? 'symlink' : 'file',
        size: 12,
        modifiedAt: '2024-01-02T00:00:00Z',
      }))
      const writes: unknown[] = []
      const held = Promise.withResolvers<void>()
      let writable = true
      let read = false
      await page.route('**/api/apps/files/**', async (route) => {
        const req = route.request()
        const url = new URL(req.url())
        if (req.method() === 'GET') {
          if (url.pathname.endsWith('/root'))
            return route.fulfill({
              json: {
                name: 'Shared storage',
                writable,
                maxUploadBytes: 1024,
                availableBytes: 1024,
                totalBytes: 2048,
              },
            })
          expect(url.pathname).toBe('/api/apps/files/entries')
          const folder = url.searchParams.get('path')
          if (folder === 'Archive') read = true
          const list = folder ? [] : entries
          return route.fulfill({
            json: { entries: list, total: list.length, offset: 0, limit: 100 },
          })
        }
        expect(req.method()).toBe('POST')
        expect(url.pathname).toBe('/api/apps/files/copy')
        writes.push(req.postDataJSON())
        if (scenario === 'conflict' && writes.length === 1)
          return route.fulfill({ status: 409, json: { error: { code: 'ALREADY_EXISTS' } } })
        if (scenario === 'revoke' || scenario === 'disconnect') await held.promise
        return route.fulfill({ status: 204 })
      })
      await page.goto('/e2e/fixture.html?theme=' + colorScheme)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      await expect(button('Notes.txt')).toBeVisible()
      for (const name of ['Select items', 'Budget.csv', 'Notes.txt', 'Duplicate files'])
        await button(name).press('Enter')
      const modal = page.getByRole('dialog')
      await expect(button('Cancel')).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(button('Copy to another folder…')).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(modal.getByRole('button', { name: 'Archive' })).toBeEnabled()
      await expect(modal.getByText('Shortcut')).toHaveCount(0)
      await expect(button('Review copy here')).toBeDisabled()
      await page.keyboard.press('Tab')
      await expect(modal.getByRole('button', { name: 'Archive', exact: true })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(button('Review copy here')).toBeEnabled()
      await button('Review copy here').press('Enter')
      expect(read).toBe(true)
      await expect(modal.getByText('From: Shared storage / Budget.csv')).toBeVisible()
      await expect(modal.getByText('To: Shared storage / Archive/Notes.txt')).toBeVisible()
      expect(writes).toEqual([])
      if (scenario === 'conflict') {
        const axe = await new AxeBuilder({ page })
          .include('usecloud-files-v0-7-0')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        expect(axe.violations).toEqual([])
        if (process.env.COPY_CAPTURE)
          await page.screenshot({
            path: process.env.COPY_CAPTURE + '/' + info.project.name + '.png',
          })
      }
      if (scenario === 'read-only') writable = false
      await button('Create 2 copies').press('Enter')
      const first = { source: 'Budget.csv', folder: 'Archive' }
      if (scenario === 'revoke' || scenario === 'disconnect') {
        await expect.poll(() => writes).toEqual([first])
        if (scenario === 'revoke') {
          await page.locator('usecloud-files-v0-7-0').evaluate((node) => {
            const app = node as ApplicationElement
            app.host = { ...app.host, permissions: ['storage.shared.read'] }
          })
          await expect(
            page
              .locator('usecloud-files-v0-7-0')
              .locator('button')
              .filter({ hasText: 'Duplicate files' }),
          ).toBeDisabled()
        } else {
          await context.setOffline(true)
          await expect(modal.getByText(/Outcome unknown/)).toBeVisible()
          await context.setOffline(false)
        }
        held.resolve()
      }
      await expect(button('Close')).toBeFocused()
      if (scenario === 'conflict') {
        await expect(modal.getByRole('status')).toHaveText('1 of 2 copied')
        await expect(modal.getByText('Skipped: name already exists')).toBeVisible()
        expect(writes).toEqual([first, { source: 'Notes.txt', folder: 'Archive' }])
      } else {
        await expect(modal.getByText('Not started')).toBeVisible()
        expect(writes).toEqual(scenario === 'read-only' ? [] : [first])
      }
      await page.keyboard.press('Enter')
      await expect(modal).toHaveCount(0)
      await expect(button('Notes.txt')).toBeVisible()
      if (scenario === 'conflict') await expect(button('Duplicate files')).toBeFocused()
    },
  )
}
