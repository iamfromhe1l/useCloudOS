import { expect, test } from '@playwright/test'

import { preparePage } from './helpers'

export function registerQuickFindTests() {
  test('Find settings leaves room for the selected tab at 160 CSS pixels', async ({ page }) => {
    await page.setViewportSize({ width: 160, height: 422 })
    await preparePage(page, 'light')
    await page.goto('/settings')
    const find = page.getByRole('button', { name: 'Find settings' })
    const tab = page.getByRole('tab', { name: 'Appearance', selected: true })
    await expect(find).toBeInViewport({ ratio: 1 })
    await expect(tab).toBeInViewport({ ratio: 1 })
    await page.evaluate(() => document.fonts.ready)
    expect(
      await tab.getByText('Appearance').evaluate((label) => {
        const range = document.createRange()
        range.selectNodeContents(label)
        return range.getClientRects().length
      }),
    ).toBe(1)
  })

  test('Find settings searches locally and restores keyboard focus through history', async ({
    page,
  }) => {
    await preparePage(page, 'light')
    await page.goto('/settings')
    const find = page.getByRole('button', { name: 'Find settings' })
    const field = page.getByRole('textbox', { name: 'Find settings' })
    await expect(find).toBeVisible()
    const requests: string[] = []
    page.on('request', (request) => {
      const { pathname, search } = new URL(request.url())
      if (pathname.startsWith('/api/')) requests.push(request.method() + ' ' + pathname + search)
    })
    await find.press('Enter')
    await expect(field).toBeFocused()
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Escape')
      await expect(find).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(field).toBeFocused()
    }
    await field.fill('wallpaper')
    await field.press('Escape')
    await expect(find).toBeFocused()
    await find.press('Enter')
    await expect(field).toHaveValue('')
    await field.pressSequentially('device')
    await expect(page.getByRole('button', { name: 'Device info Device information' })).toBeVisible()
    expect(requests).toEqual([])
    await field.press('Enter')
    const title = page.getByRole('heading', { name: 'Device information' })
    await expect(title).toBeFocused()
    await expect(page).toHaveURL(/\/settings\?section=system$/)
    await expect(
      page.getByRole('tabpanel').getByText('usecloud-dev', { exact: true }),
    ).toBeVisible()
    expect(requests).toEqual(['GET /api/v1/system/info'])
    await page.goBack()
    await expect(page).toHaveURL(/\/settings$/)
    await expect(find).toBeFocused()
    await expect(find).toBeInViewport()
    await page.goForward()
    await expect(title).toBeFocused()
  })

  for (const id of ['development', 'another-member']) {
    test(
      'Find settings drops privileged results on session refresh for ' + id,
      async ({ page }) => {
        await page.clock.install()
        await preparePage(page, 'dark')
        await page.goto('/settings')
        const find = page.getByRole('button', { name: 'Find settings' })
        const field = page.getByRole('textbox', { name: 'Find settings' })
        await find.press('Enter')
        await field.fill('family')
        await expect(page.getByRole('button', { name: /Manage family/ })).toBeVisible()
        const privileged: string[] = []
        page.on('request', (request) => {
          const path = new URL(request.url()).pathname
          if (path.startsWith('/api/v1/family/')) privileged.push(path)
        })
        await page.route('**/api/v1/session', (route) =>
          route.fulfill({ json: { id, username: id, role: 'user' } }),
        )
        await page.clock.fastForward(60001)
        await expect(page).toHaveURL(/\/$/)
        await expect(page.getByRole('dialog', { name: 'Find settings' })).toHaveCount(0)
        await page.goto('/settings')
        await find.press('Enter')
        await expect(field).toHaveValue('')
        for (const term of ['family', 'runtime']) {
          await field.fill(term)
          await field.press('Enter')
          await expect(page.getByText('No matches. Try a section name.')).toBeVisible()
        }
        await expect(page).toHaveURL(/\/settings$/)
        expect(privileged).toEqual([])
      },
    )
  }

  for (const theme of ['light', 'dark']) {
    test(
      'Find settings follows the window across the shell breakpoint ' + theme,
      async ({ page }) => {
        await preparePage(page, theme)
        await page.setViewportSize({ width: 599, height: 844 })
        await page.goto('/settings')
        const find = page.getByRole('button', { name: 'Find settings' })
        const field = page.getByRole('textbox', { name: 'Find settings' })
        for (const width of [600, 320, 1440, 599]) {
          await find.press('Enter')
          await expect(field).toHaveValue('')
          await field.fill('wallpaper')
          await page.setViewportSize({ width, height: 844 })
          await expect(field).toBeFocused()
          await expect(field).toHaveValue('wallpaper')
          await page.keyboard.press('Escape')
          await expect(find).toBeFocused()
          await expect(find).toBeInViewport({ ratio: 1 })
          await expect(page.getByRole('group', { name: 'Application controls' })).toHaveCount(0)
          await expect(
            page.locator('[data-window-titlebar]').getByRole('button', { name: 'Find settings' }),
          ).toHaveCount(width >= 600 ? 1 : 0)
          if (width >= 600) {
            await page.keyboard.press('Tab')
            await expect(page.getByRole('button', { name: 'Maximize window' })).toBeFocused()
            await page.keyboard.press('Tab')
            await expect(page.getByRole('button', { name: 'Close Settings' })).toBeFocused()
          }
        }
      },
    )

    test('Find settings keeps focus during confirmed refresh ' + theme, async ({ page }) => {
      await page.clock.install()
      await preparePage(page, theme)
      await page.goto('/settings')
      await page.getByRole('button', { name: 'Find settings' }).press('Enter')
      const field = page.getByRole('textbox', { name: 'Find settings' })
      const runtime = page.getByRole('button', { name: /Runtime review/ })
      const close = page
        .getByRole('dialog', { name: 'Find settings' })
        .getByRole('button', { name: 'Close' })
      await field.fill('runtime')
      for (const moved of [false, true]) {
        await field.press('Tab')
        await expect(close).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(runtime).toBeFocused()
        if (moved) await page.keyboard.press('Shift+Tab')
        let release!: () => void
        const gate = new Promise<void>((resolve) => {
          release = resolve
        })
        await page.route(
          '**/api/v1/session',
          async (route) => {
            await gate
            await route.fallback()
          },
          { times: 1 },
        )
        try {
          await page.clock.fastForward(60001)
          await expect(runtime).toHaveCount(0)
          await expect(moved ? close : field).toBeFocused()
        } finally {
          release()
        }
        await expect(runtime).toBeVisible()
        await expect(moved ? close : field).toBeFocused()
        await expect(field).toHaveValue('runtime')
      }
    })
  }
}
