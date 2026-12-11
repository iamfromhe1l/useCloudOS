import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

import { preparePage } from './helpers'

for (const scale of [100, 200]) {
  test('compact Dock fits its labels at ' + scale + '%', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await preparePage(page, 'dark')
    await page.goto('/apps/containers')
    await expect(page.getByText('example-container', { exact: true })).toBeVisible()
    await page.addStyleTag({ content: 'html {font-size:' + scale + '%}' })
    await page.evaluate(() => document.fonts.ready)
    const toolbar = page.getByRole('toolbar', { name: 'Application launcher' })
    const links = toolbar.getByRole('link')
    const frame = await toolbar.boundingBox()
    for (const link of await links.all()) {
      const label = link.getByText((await link.getAttribute('aria-label'))!, { exact: true })
      const bounds = await link.boundingBox()
      const text = await label.boundingBox()
      const icon = await link.locator('[data-size=dock]').boundingBox()
      expect(bounds!.height).toBeGreaterThanOrEqual(44)
      expect(bounds!.width).toBeGreaterThanOrEqual(44)
      expect(icon!.y).toBeGreaterThan(frame!.y)
      expect(text!.y).toBeGreaterThanOrEqual(icon!.y + icon!.height)
      expect(text!.y + text!.height).toBeLessThan(bounds!.y + bounds!.height)
      expect(bounds!.y + bounds!.height).toBeLessThan(frame!.y + frame!.height)
      expect(
        await label.evaluate(
          (el) => el.clientHeight >= el.scrollHeight && el.clientWidth >= el.scrollWidth,
        ),
      ).toBe(true)
    }
    if (scale === 200) {
      const selected = links.getByText('Containers', { exact: true })
      await links.first().focus()
      for (let i = 1; i < (await links.count()); i++) {
        await page.keyboard.press('ArrowRight')
        await expect(links.nth(i)).toBeFocused()
      }
      await expect(toolbar.getByRole('link', { name: 'Containers' })).toBeFocused()
      const visibleLabel = await selected.boundingBox()
      expect(visibleLabel!.x + visibleLabel!.width).toBeLessThanOrEqual(frame!.x + frame!.width)
    }
    const output = process.env.USECLOUD_DS3_SHELL_EVIDENCE
    if (output) {
      await mkdir(output, { recursive: true })
      await page.screenshot({ path: join(output, 'compact-dark-' + scale + '.png') })
    }
    await links.first().focus()
    await page.keyboard.press('End')
    const actions = toolbar.getByRole('button', { name: 'Application actions' })
    await expect(actions).toBeFocused()
    const target = await actions.boundingBox()
    expect(target!.x + target!.width).toBeLessThanOrEqual(frame!.x + frame!.width)
  })
}
