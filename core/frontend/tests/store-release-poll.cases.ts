import { expect, test } from '@playwright/test'

import { base, exact, pin, setup } from './store-release-fixture'

export function registerPollTests() {
  for (const mode of ['same', 'changed', 'denied', 'read interrupted']) {
    test('Release poll during decision ' + mode, async ({ page }) => {
      const { state, select, button, requests } = await setup(page)
      await select()
      await button('Revoke').click()
      await page.getByRole('checkbox').check()
      let release!: () => void
      const held = new Promise<void>((r) => {
        release = r
      })
      const writes: string[] = []
      let waiting = false
      await page.route('**/api/v1/store/releases/**', async (route) => {
        const req = route.request()
        if (req.method() === 'POST') {
          writes.push(new URL(req.url()).pathname)
          state.items = [{ ...pin, expires: undefined, status: 'revoked', revision: '14' }]
          if (mode !== 'read interrupted') {
            waiting = true
            await held
          }
          return route.fulfill({ status: 204 })
        }
        if (mode === 'read interrupted' && !waiting) {
          waiting = true
          await held
        }
        return route.fallback()
      })
      await button('Revoke permanently').click()
      await expect.poll(() => waiting).toBe(true)
      const start = requests.length
      if (mode === 'changed') state.id = 'another-admin'
      if (mode === 'denied') state.role = 'user'
      let resume!: () => void
      const poll = new Promise<void>((r) => {
        resume = r
      })
      await page.route(
        '**/api/v1/session',
        async (r) => {
          await poll
          await r.fallback()
        },
        { times: 1 },
      )
      await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      await expect(page.getByText('Checking session…')).toBeVisible()
      resume()
      if (mode === 'changed' || mode === 'denied') {
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await expect(page).toHaveURL(new URL('/', page.url()).href)
        await expect(button('Review releases')).toHaveCount(0)
        expect(requests.slice(start)).toEqual([])
      } else {
        await expect.poll(() => requests.slice(start)).toEqual(['GET ' + exact])
        await expect(page.getByText('Approval revoked')).toBeVisible()
        await expect(page.getByText(/Decision unconfirmed/)).toBeVisible()
      }
      release()
      expect(requests.slice(start)).not.toContain('GET ' + base)
      expect(writes).toEqual([exact + '/revoke'])
    })
  }
}
