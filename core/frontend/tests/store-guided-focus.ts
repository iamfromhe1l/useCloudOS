import { expect, type Page } from '@playwright/test'

export async function checkPlanFocus(
  page: Page,
  writes: string[],
  shot: (stage: string) => Promise<void>,
) {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const panel = page.getByRole('region', { name: 'Setup plan' })
  const later = button('Do later')
  for (const move of [false, true]) {
    await button('Review Files in Store').focus()
    await page.keyboard.press('Tab')
    await expect(later).toBeFocused()
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(
      '**/api/v1/apps',
      async (route) => {
        await held
        await route.fallback()
      },
      { times: 1 },
    )
    const started = page.waitForRequest('**/api/v1/apps')
    await page.clock.fastForward(30001)
    await started
    try {
      await expect(panel.getByText('Checking apps…')).toBeVisible()
      await expect(later).toBeFocused()
      await expect(later).toBeDisabled()
      if (!move) await shot('focused-poll')
      await page.keyboard.press('Enter')
      if (move) await page.keyboard.press('Shift+Tab')
    } finally {
      release()
    }
    await expect(panel.getByText('Next up · Files')).toBeVisible()
    await expect(later).toBeEnabled()
    await expect(move ? button('Review Files in Store') : later).toBeFocused()
    expect(writes).toEqual([])
  }
}
