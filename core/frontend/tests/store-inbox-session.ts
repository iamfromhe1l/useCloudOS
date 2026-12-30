import { expect, test } from '@playwright/test'

import { setupInbox } from './store-inbox-fixture'

for (const denial of ['logout', 'user', 'other', 'late', 'back', 'changed']) {
  test('bind review to current administrator and candidate: ' + denial, async ({ page }) => {
    await page.clock.install()
    const state = await setupInbox(page, 'dark')
    const panel = page.getByRole('region', { name: 'Catalog versions' })
    const review = panel.getByRole('button', { name: 'Review Photos · photos' })
    const back = page.getByRole('button', { name: 'Back to versions' })
    await panel.getByRole('button', { name: 'Check versions' }).press('Enter')
    await review.focus()
    if (denial === 'back') {
      await review.press('Enter')
      await expect(back).toBeFocused()
    }
    if (denial === 'changed') await page.clock.fastForward(20000)
    let release!: () => void
    const held = new Promise<void>((r) => {
      release = r
    })
    let seen = 0
    await page.route(
      '**/api/v1/session',
      async (r) => {
        seen++
        if (denial === 'late' || denial === 'changed') await held
        await r.fulfill({
          status: denial === 'logout' ? 401 : 200,
          json: {
            id: ['other', 'back'].includes(denial) ? 'second' : 'development',
            role: denial === 'user' ? 'user' : 'admin',
          },
        })
      },
      { times: 1 },
    )
    await (denial === 'back' ? back : review).press('Enter')
    try {
      await expect.poll(() => seen).toBe(1)
      if (denial === 'late') await page.clock.fastForward(15001)
      if (denial === 'changed') {
        state.revision = 'd'.repeat(64)
        const poll = page.waitForResponse('**/api/v1/apps')
        await page.clock.fastForward(10001)
        await (await poll).finished()
        release()
      }
      await expect(panel.getByText(/Versions unconfirmed/)).toBeVisible()
    } finally {
      release()
    }
    await expect(back).toHaveCount(0)
    await expect(review).toHaveCount(0)
    const again = panel.getByRole('button', { name: 'Check again' })
    if (denial !== 'back') await expect(again).toBeFocused()
    await again.press('Enter')
    await expect(review).toBeVisible()
  })
}

for (const mode of ['same', 'immediate', 'other', 'role', 'denied', 'expired']) {
  test('review after session becomes stale: ' + mode, async ({ page }) => {
    await setupInbox(page, 'light')
    const panel = page.getByRole('region', { name: 'Catalog versions' })
    const review = panel.getByRole('button', { name: 'Review Photos · photos' })
    const back = page.getByRole('button', { name: 'Back to versions' })
    await panel.getByRole('button', { name: 'Check versions' }).press('Enter')
    await review.focus()
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:06Z'))
    await page.evaluate(() => {
      const original = window.fetch
      const modes: string[] = []
      Object.assign(window, { modes })
      window.fetch = (input, init) => {
        if (String(input).endsWith('/api/v1/session')) modes.push(init?.cache ?? 'default')
        return original(input, init)
      }
    })
    const modes = () => page.evaluate(() => Reflect.get(window, 'modes'))
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let count = 0
    await page.route('**/api/v1/session', async (route) => {
      if (++count !== 2) return route.fallback()
      await held
      return route.fulfill({
        status: mode === 'denied' ? 401 : 200,
        json: {
          id: mode === 'other' ? 'another' : 'development',
          role: mode === 'role' ? 'user' : 'admin',
        },
      })
    })
    const compare = page.getByRole('button', { name: 'Compare update access' })
    await review.press('Enter')
    try {
      await expect.poll(modes).toEqual(['no-store', 'default'])
      await expect(back).toBeFocused()
      if (mode === 'same') await compare.focus()
      if (mode === 'immediate') await back.press('Enter')
      await expect(review).toHaveCount(0)
    } finally {
      release()
    }
    if (['other', 'role', 'denied'].includes(mode)) {
      await expect(back).toHaveCount(0)
      await expect(review).toHaveCount(0)
      return
    }
    if (mode !== 'immediate') {
      await expect(page.getByText('Update history', { exact: true })).toBeVisible()
      if (mode === 'same') await expect(compare).toBeFocused()
      if (mode === 'expired') await page.clock.setFixedTime(new Date('2026-10-14T20:44:01Z'))
      await back.press('Enter')
    }
    await expect.poll(modes).toEqual(['no-store', 'default', 'no-store'])
    if (mode === 'expired') {
      await expect(panel.getByText(/Versions unconfirmed/)).toBeVisible()
      await expect(review).toHaveCount(0)
    } else await expect(review).toBeFocused()
  })
}
