import { expect, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

export function registerAppearanceTests() {
  test('appearance previews reflect the selected mode and generated palette', async ({ page }) => {
    await preparePage(page, 'dark')
    await page.goto('/settings')
    const choices = page.getByRole('radio', { name: /^(Light|Dark|System)$/ })
    await expect(choices).toHaveCount(3)
    const light = page.getByRole('radio', { name: 'Light', exact: true })
    const dark = page.getByRole('radio', { name: 'Dark', exact: true })
    await expect(dark).toBeChecked()
    const lightPalette = light.locator('[data-preview-palette="light"]')
    const darkPalette = dark.locator('[data-preview-palette="dark"]')
    await expect(lightPalette).toBeVisible()
    await expect(darkPalette).toBeVisible()
    const read = (locator: typeof lightPalette) =>
      locator.evaluate((element) => getComputedStyle(element).getPropertyValue('--uc-surface'))
    expect(await read(lightPalette)).not.toBe(await read(darkPalette))
    await dark.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(light).toBeFocused()
    await page.keyboard.press('Space')
    await expect(light).toBeChecked()
    await expect(dark).not.toBeChecked()
    const previous = await read(lightPalette)
    await page.getByRole('radio', { name: 'Blue', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme-seed', '#6b9ee5')
    await expect.poll(() => read(lightPalette)).not.toBe(previous)
    await assertShellGeometry(page)
  })
}

export function registerWorkspacePreviewTests() {
  test('Workspace preview follows the active palette and stays reachable across resize', async ({
    page,
  }) => {
    await preparePage(page, 'dark')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/settings')
    const preview = page.locator('[data-workspace-preview]')
    const mode = page.getByRole('radio', { name: 'Dark', exact: true })
    const accent = page.getByRole('radio', { name: 'Moss', exact: true })
    await expect(accent).toBeChecked()
    await page.evaluate(() => document.fonts.ready)
    for (const item of [preview, mode, accent]) await expect(item).toBeInViewport({ ratio: 1 })
    const palette = () =>
      preview.evaluate((el) => getComputedStyle(el).getPropertyValue('--uc-primary-container'))
    const original = await palette()
    await accent.focus()
    await page.keyboard.down('ArrowRight')
    await expect(page.getByRole('radio', { name: 'Lime', exact: true })).toBeChecked()
    await page.keyboard.up('ArrowRight')
    await expect.poll(palette).not.toBe(original)
    await mode.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByRole('radio', { name: 'Light', exact: true })).toBeFocused()
    await page.keyboard.press('Space')
    await expect(preview).toHaveAttribute('data-workspace-preview', 'light')
    await page.goto('/settings?section=network')
    const network = page.getByRole('tab', { name: 'Network' })
    for (const width of [390, 1440, 768, 390]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(network).toHaveAttribute('aria-selected', 'true')
      await expect(network).toBeInViewport({ ratio: 1 })
    }
    await network.press('Home')
    await expect(page.getByRole('tab', { name: 'Appearance' })).toBeFocused()
    await expect(page.getByRole('tab', { name: 'Appearance' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await page.goBack()
    await expect(network).toHaveAttribute('aria-selected', 'true')
    await expect(network).toBeInViewport({ ratio: 1 })
  })
}
