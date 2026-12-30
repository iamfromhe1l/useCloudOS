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
