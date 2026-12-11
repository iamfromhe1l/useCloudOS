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
